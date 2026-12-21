// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
import {
	type CandidatoNaDistribuicao,
	cobrancaDevida,
	type PassoDaDistribuicao,
	proximaAbertura,
	proximoPassoDaDistribuicao,
	type RegrasDaDistribuicao,
} from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	AvisarGerenteSemContato,
	CobrarPrimeiroContato,
	DevolverLeadAGerente,
	EnviarLeadPelaDistribuicao,
	PausarPorFaltaDeResposta,
} from '@lead/usecases'
import { db } from '@shared/db/drizzle'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RodarDistribuicaoInputSchema = z.object({})
export const RodarDistribuicaoOutputSchema = z.object({
	ligada: z.boolean(),
	matriculados: z.number(),
	pausados: z.number(),
	enviados: z.number(),
	devolvidos: z.number(),
	encerrados: z.number(),
	esperando: z.number(),
	cobrados: z.number(),
	gerenteAvisada: z.number(),
	falhas: z.number(),
})

type Contagem = z.infer<typeof RodarDistribuicaoOutputSchema>

/**
 * A distribuição automática dos leads (desenho aprovado pelo Gabriel em 08/12/2026), a cada minuto (`pg_cron`, migration
 * 0086). O cron só chama a API com a distribuição ligada; desligada, esta rotina não faz nada.
 *
 * **Por que a cada minuto.** O prazo de cada corretor é de minutos (5, na proposta). A rotina de 15 em 15 deixaria o
 * lead parado até 15 minutos depois de cada expiração; com 1 minuto, o atraso máximo é de 1 minuto.
 *
 * Cada passada:
 * 1. põe na distribuição os leads novos (`matricular`), inclusive de noite — eles esperam a abertura;
 * 2. tira da distribuição, até a próxima abertura, quem perdeu `perdidosParaPausar` envios seguidos sem responder
 *    (21/12), antes de mandar lead a alguém;
 * 3. para cada lead na distribuição, o mais antigo primeiro, numa transação com o lead travado, decide o passo
 *    (`proximoPassoDaDistribuicao`) e o faz: envia ao próximo do rodízio, devolve à gerente, ou encerra a passagem
 *    (aceito, enviado à mão, fora da fila);
 * 4. para cada lead aceito sem contato, cobra o corretor com 1 h e avisa a gerente com 3 h, contadas dentro do horário.
 *
 * **Duas passadas ao mesmo tempo** (o cron atrasado, duas instâncias da API) não mandam o mesmo lead a dois corretores:
 * a segunda espera a trava do lead, relê os envios e vê o da primeira aguardando. A mesma trava serializa a rotina com
 * o envio à mão da gerente (`EnviarLead`). E não mandam dois leads ao mesmo corretor: o escolhido é reservado
 * (`reservar`), e quem perde a reserva escolhe o próximo.
 *
 * `somente-leitura`, como as outras rotinas que orquestram: quem audita é cada usecase do passo. O que ela grava sem
 * evento é a contabilidade da própria distribuição (a matrícula e o fim da passagem), não o negócio.
 */
@injectable()
export class RodarDistribuicao extends Handler<
	typeof RodarDistribuicaoInputSchema,
	typeof RodarDistribuicaoOutputSchema
> {
	readonly name = 'rodar_distribuicao'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = RodarDistribuicaoInputSchema
	readonly outputSchema = RodarDistribuicaoOutputSchema

	constructor(
		private readonly relogio: Relogio,
		private readonly distribuicao: DistribuicaoRepository,
		private readonly enviar: EnviarLeadPelaDistribuicao,
		private readonly devolver: DevolverLeadAGerente,
		private readonly cobrar: CobrarPrimeiroContato,
		private readonly avisarGerente: AvisarGerenteSemContato,
		private readonly pausar: PausarPorFaltaDeResposta,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const contagem: Contagem = {
			ligada: false,
			matriculados: 0,
			pausados: 0,
			enviados: 0,
			devolvidos: 0,
			encerrados: 0,
			esperando: 0,
			cobrados: 0,
			gerenteAvisada: 0,
			falhas: 0,
		}
		const regras = await this.distribuicao.regras()
		if (!regras.ligada || !regras.ligadaEm) return contagem
		contagem.ligada = true

		contagem.matriculados = await this.distribuicao.matricular(regras.ligadaEm, this.relogio.agora())

		for (const corretorId of await this.distribuicao.quemPerdeuEnvios(
			this.relogio.agora(),
			regras.perdidosParaPausar,
		)) {
			try {
				if (await this.pausarQuemNaoResponde(corretorId, regras, ctx)) contagem.pausados += 1
			} catch (erro) {
				contagem.falhas += 1
				console.error('distribuicao: falha na pausa', { corretorId, erro: erroParaOLog(erro) })
			}
		}

		for (const leadId of await this.distribuicao.abertas()) {
			try {
				await this.andar(leadId, regras, contagem, ctx)
			} catch (erro) {
				contagem.falhas += 1
				console.error('distribuicao: falha no lead', { leadId, erro: erroParaOLog(erro) })
			}
		}

		for (const leadId of await this.distribuicao.cobrancasAbertas()) {
			try {
				await this.cobrarContato(leadId, regras, contagem, ctx)
			} catch (erro) {
				contagem.falhas += 1
				console.error('distribuicao: falha na cobrança', { leadId, erro: erroParaOLog(erro) })
			}
		}

		return contagem
	}

	/** Um passo de um lead, com ele travado do começo ao fim. */
	private andar(leadId: string, regras: RegrasDaDistribuicao, contagem: Contagem, ctx: ExecutionContext) {
		return db.transaction(async tx => {
			const passagem = await this.distribuicao.travarPassagem(leadId, tx)
			if (!passagem || passagem.desfecho) return
			/** A hora de depois da trava: a passada que esperou a outra decide pelo relógio de agora. */
			const agora = this.relogio.agora()
			const lead = await this.distribuicao.leadNaDistribuicao(leadId, agora, tx)
			if (!lead) return
			const candidatos = await this.distribuicao.candidatos(agora, regras.perdidosParaPausar, tx)
			const passo = await this.passoComReserva(lead, candidatos, agora, regras, tx)
			const noPasso = { ...ctx, tx }

			switch (passo.tipo) {
				case 'ESPERAR':
					contagem.esperando += 1
					return
				case 'ENCERRAR':
					await this.distribuicao.encerrar(leadId, passo.desfecho, passo.envioAceitoId, agora, tx)
					contagem.encerrados += 1
					return
				case 'DEVOLVER':
					await this.devolver.execute(
						{
							leadId,
							clienteId: lead.clienteId,
							tentativas: passo.tentativas,
							encerrarEnvioId: passo.encerrarEnvioId,
						},
						noPasso,
					)
					contagem.devolvidos += 1
					return
				case 'ENVIAR':
					await this.enviar.execute(
						{
							leadId,
							clienteId: lead.clienteId,
							corretorId: passo.corretorId,
							tentativa: passo.tentativa,
							doLink: passo.doLink,
							prazoMinutos: regras.prazoDoAceiteMinutos,
							encerrarEnvioId: passo.encerrarEnvioId,
						},
						noPasso,
					)
					contagem.enviados += 1
					return
			}
		})
	}

	/**
	 * O passo, com o corretor escolhido reservado: quem outra passada acabou de reservar (ou já tem envio esperando)
	 * vira ocupado, e o passo é decidido de novo. No pior caso, uma volta por candidato.
	 */
	private async passoComReserva(
		lead: Parameters<typeof proximoPassoDaDistribuicao>[0],
		candidatos: CandidatoNaDistribuicao[],
		agora: Date,
		regras: RegrasDaDistribuicao,
		tx: Transaction,
	): Promise<PassoDaDistribuicao> {
		const vistos = candidatos.map(c => ({ ...c }))
		for (;;) {
			const passo = proximoPassoDaDistribuicao(lead, vistos, agora, regras)
			if (passo.tipo !== 'ENVIAR' || (await this.distribuicao.reservar(passo.corretorId, agora, tx)))
				return passo
			const perdido = vistos.find(c => c.id === passo.corretorId)
			if (!perdido) return passo
			perdido.ocupado = true
		}
	}

	/**
	 * A pausa de quem perdeu envios seguidos, com a linha dele travada e a conta relida: duas passadas pausam uma vez, e
	 * quem voltou ou respondeu entre a leitura e a trava fica.
	 */
	private pausarQuemNaoResponde(corretorId: string, regras: RegrasDaDistribuicao, ctx: ExecutionContext) {
		return db.transaction(async tx => {
			await this.distribuicao.travarPessoa(corretorId, tx)
			const agora = this.relogio.agora()
			const ainda = await this.distribuicao.quemPerdeuEnvios(agora, regras.perdidosParaPausar, corretorId, tx)
			if (ainda.length === 0) return false
			await this.pausar.execute(
				{ corretorId, perdidos: regras.perdidosParaPausar, ate: proximaAbertura(agora, regras) },
				{ ...ctx, tx },
			)
			return true
		})
	}

	/**
	 * A cobrança de um lead aceito. Acaba sem aviso quando o contato chegou ou quando o lead mudou de mãos (a gerente o
	 * passou a outro); acaba com o aviso à gerente.
	 */
	private cobrarContato(
		leadId: string,
		regras: RegrasDaDistribuicao,
		contagem: Contagem,
		ctx: ExecutionContext,
	) {
		return db.transaction(async tx => {
			const passagem = await this.distribuicao.travarPassagem(leadId, tx)
			if (passagem?.desfecho !== 'ACEITO') return
			const agora = this.relogio.agora()
			const cobranca = await this.distribuicao.cobranca(leadId, tx)
			if (!cobranca) return
			if (cobranca.contatoRegistrado || cobranca.responsavelAtualId !== cobranca.corretorId) {
				await this.distribuicao.encerrarCobranca(leadId, agora, tx)
				return
			}
			const devida = cobrancaDevida(cobranca, agora, regras)
			const noPasso = { ...ctx, tx }
			const base = {
				leadId,
				clienteId: cobranca.clienteId,
				envioId: cobranca.envioId,
				corretorId: cobranca.corretorId,
				minutos: devida.minutos,
			}
			if (devida.cobrar) {
				await this.cobrar.execute(base, noPasso)
				contagem.cobrados += 1
			}
			if (devida.avisarGerente) {
				await this.avisarGerente.execute({ ...base, corretorNome: cobranca.corretorNome }, noPasso)
				contagem.gerenteAvisada += 1
			}
		})
	}
}

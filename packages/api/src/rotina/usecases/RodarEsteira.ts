// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
import { cobrancaDevida, proximoPassoDaEsteira, type RegrasDaEsteira } from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EsteiraRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	AvisarGerenteSemContato,
	CobrarPrimeiroContato,
	DevolverLeadAGerente,
	EnviarLeadPelaEsteira,
} from '@lead/usecases'
import { db } from '@shared/db/drizzle'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RodarEsteiraInputSchema = z.object({})
export const RodarEsteiraOutputSchema = z.object({
	ligada: z.boolean(),
	matriculados: z.number(),
	enviados: z.number(),
	devolvidos: z.number(),
	encerrados: z.number(),
	esperando: z.number(),
	cobrados: z.number(),
	gerenteAvisada: z.number(),
	falhas: z.number(),
})

type Contagem = z.infer<typeof RodarEsteiraOutputSchema>

/**
 * A esteira automática dos leads (desenho aprovado pelo Gabriel em 08/12/2026), a cada minuto (`pg_cron`, migration
 * 0086). O cron só chama a API com a esteira ligada; desligada, esta rotina não faz nada.
 *
 * **Por que a cada minuto.** O prazo de cada corretor é de minutos (5, na proposta). A rotina de 15 em 15 deixaria o
 * lead parado até 15 minutos depois de cada expiração; com 1 minuto, o atraso máximo é de 1 minuto.
 *
 * Cada passada:
 * 1. põe na esteira os leads novos (`matricular`), inclusive de noite — eles esperam a abertura;
 * 2. para cada lead na esteira, numa transação com o lead travado, decide o passo (`proximoPassoDaEsteira`) e o faz:
 *    envia ao próximo do rodízio, devolve à gerente, ou encerra a passagem (aceito, enviado à mão, fora da fila);
 * 3. para cada lead aceito sem contato, cobra o corretor com 1 h e avisa a gerente com 3 h, contadas dentro do horário.
 *
 * **Duas passadas ao mesmo tempo** (o cron atrasado, duas instâncias da API) não mandam o mesmo lead a dois corretores:
 * a segunda espera a trava do lead, relê os envios e vê o da primeira aguardando. A mesma trava serializa a rotina com
 * o envio à mão da gerente (`EnviarLead`).
 *
 * `somente-leitura`, como as outras rotinas que orquestram: quem audita é cada usecase do passo. O que ela grava sem
 * evento é a contabilidade da própria esteira (a matrícula e o fim da passagem), não o negócio.
 */
@injectable()
export class RodarEsteira extends Handler<typeof RodarEsteiraInputSchema, typeof RodarEsteiraOutputSchema> {
	readonly name = 'rodar_esteira'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = RodarEsteiraInputSchema
	readonly outputSchema = RodarEsteiraOutputSchema

	constructor(
		private readonly relogio: Relogio,
		private readonly esteira: EsteiraRepository,
		private readonly enviar: EnviarLeadPelaEsteira,
		private readonly devolver: DevolverLeadAGerente,
		private readonly cobrar: CobrarPrimeiroContato,
		private readonly avisarGerente: AvisarGerenteSemContato,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const contagem: Contagem = {
			ligada: false,
			matriculados: 0,
			enviados: 0,
			devolvidos: 0,
			encerrados: 0,
			esperando: 0,
			cobrados: 0,
			gerenteAvisada: 0,
			falhas: 0,
		}
		const regras = await this.esteira.regras()
		if (!regras.ligada || !regras.ligadaEm) return contagem
		contagem.ligada = true

		contagem.matriculados = await this.esteira.matricular(regras.ligadaEm, this.relogio.agora())

		for (const leadId of await this.esteira.abertas()) {
			try {
				await this.andar(leadId, regras, contagem, ctx)
			} catch (erro) {
				contagem.falhas += 1
				console.error('esteira: falha no lead', { leadId, erro: erroParaOLog(erro) })
			}
		}

		for (const leadId of await this.esteira.cobrancasAbertas()) {
			try {
				await this.cobrarContato(leadId, regras, contagem, ctx)
			} catch (erro) {
				contagem.falhas += 1
				console.error('esteira: falha na cobrança', { leadId, erro: erroParaOLog(erro) })
			}
		}

		return contagem
	}

	/** Um passo de um lead, com ele travado do começo ao fim. */
	private andar(leadId: string, regras: RegrasDaEsteira, contagem: Contagem, ctx: ExecutionContext) {
		return db.transaction(async tx => {
			const passagem = await this.esteira.travarPassagem(leadId, tx)
			if (!passagem || passagem.desfecho) return
			/** A hora de depois da trava: a passada que esperou a outra decide pelo relógio de agora. */
			const agora = this.relogio.agora()
			const lead = await this.esteira.leadNaEsteira(leadId, agora, tx)
			if (!lead) return
			const candidatos = await this.esteira.candidatos(tx)
			const passo = proximoPassoDaEsteira(lead, candidatos, agora, regras)
			const noPasso = { ...ctx, tx }

			switch (passo.tipo) {
				case 'ESPERAR':
					contagem.esperando += 1
					return
				case 'ENCERRAR':
					await this.esteira.encerrar(leadId, passo.desfecho, passo.envioAceitoId, agora, tx)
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
	 * A cobrança de um lead aceito. Acaba sem aviso quando o contato chegou ou quando o lead mudou de mãos (a gerente o
	 * passou a outro); acaba com o aviso à gerente.
	 */
	private cobrarContato(leadId: string, regras: RegrasDaEsteira, contagem: Contagem, ctx: ExecutionContext) {
		return db.transaction(async tx => {
			const passagem = await this.esteira.travarPassagem(leadId, tx)
			if (passagem?.desfecho !== 'ACEITO') return
			const agora = this.relogio.agora()
			const cobranca = await this.esteira.cobranca(leadId, tx)
			if (!cobranca) return
			if (cobranca.contatoRegistrado || cobranca.responsavelAtualId !== cobranca.corretorId) {
				await this.esteira.encerrarCobranca(leadId, agora, tx)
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

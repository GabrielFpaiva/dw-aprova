// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DispositivoRepository } from '@dispositivo/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PushProvider } from '@shared/push'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LembreteRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Depois de quanto tempo um aviso vencido deixa de valer a pena.
 *
 * Seis horas porque o menor intervalo da fila é o de 2 h antes da visita: passado esse tempo,
 * "sua visita é daqui a pouco" chega depois da hora e informa errado. Aviso atrasado é pior
 * que aviso nenhum — quem recebe acha que se enganou de dia.
 */
const MAXIMO_DE_ATRASO_HORAS = 6

const FUSO = 'America/Fortaleza'

export const EnviarLembreteDeVisitaInputSchema = z.object({
	lembreteId: z.uuid(),
	visitaId: z.uuid(),
	clienteId: z.uuid(),
	tipo: z.enum(['CONFIRMACAO', 'LEMBRETE_24H', 'LEMBRETE_2H', 'AVISO_ALTERACAO', 'AVISO_CANCELAMENTO']),
	inicioEm: z.coerce.date(),
	atrasoHoras: z.number().int().min(0),
	/** Reivindicação anterior a isto conta como abandonada e pode ser retomada. */
	limiteDaReivindicacao: z.coerce.date(),
	/** O que a equipe escreveu ao cancelar. É o que o cliente lê no aviso. */
	motivo: z.string().nullable().default(null),
})

export const EnviarLembreteDeVisitaOutputSchema = z.object({
	aparelhos: z.number(),
	entregues: z.number(),
	/** Fechado sem enviar porque venceu há tempo demais. */
	atrasado: z.boolean(),
	/** Falso quando outra execução levou o aviso, ou a visita foi cancelada no meio. */
	reivindicado: z.boolean(),
})

function quando(inicioEm: Date): string {
	return inicioEm.toLocaleString('pt-BR', {
		timeZone: FUSO,
		day: '2-digit',
		month: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
	})
}

/**
 * O texto de cada aviso. Fala com o cliente, então não usa palavra de escritório: nada de
 * "interesse", "etapa" ou "unidade" — quem recebe está esperando ver um apartamento.
 */
function texto(tipo: string, inicioEm: Date, motivo: string | null): { titulo: string; corpo: string } {
	switch (tipo) {
		case 'CONFIRMACAO':
			return { titulo: 'Visita marcada', corpo: `Sua visita ficou para ${quando(inicioEm)}.` }
		case 'LEMBRETE_24H':
			return { titulo: 'Sua visita é amanhã', corpo: `Amanhã, ${quando(inicioEm)}. Até lá!` }
		case 'LEMBRETE_2H':
			return { titulo: 'Sua visita é daqui a pouco', corpo: `Hoje, ${quando(inicioEm)}.` }
		case 'AVISO_ALTERACAO':
			return { titulo: 'Sua visita mudou de horário', corpo: `Agora é ${quando(inicioEm)}.` }
		default:
			/**
			 * O motivo não é enfeite: `CancelarVisita` o exige justamente porque é o que o cliente
			 * lê aqui. Sem ele o aviso vira "sua visita foi cancelada" e nada depois — que é o que
			 * o docstring de lá diz para não acontecer.
			 */
			return {
				titulo: 'Sua visita foi cancelada',
				corpo: motivo
					? `${motivo} Fale com seu corretor para remarcar.`
					: 'Fale com seu corretor para remarcar.',
			}
	}
}

/**
 * Entrega um aviso de visita nos aparelhos do cliente.
 *
 * **Reivindica a linha antes de enviar.** A linha vai a `ENVIANDO` numa escrita condicional, e
 * só quem ganhou essa escrita manda push. Perdeu a corrida, devolve `reivindicado: false` e não
 * envia nada.
 *
 * O estado de trabalho existe porque push não tem desfazer, e os dois atalhos perdem mensagem:
 * marcar `ENVIADO` **depois** do envio deixa duas execuções sobrepostas mandarem a mesma coisa,
 * e deixa o aviso de uma visita recém-cancelada sair antes de alguém descobrir; marcar `ENVIADO`
 * **antes** perde o aviso em silêncio se o processo cair entre a marcação e o envio — a linha
 * fica fechada e a mensagem nunca saiu. Com `ENVIANDO` e prazo, a rodada seguinte retoma o que
 * ficou pelo caminho.
 *
 * **Desfechos:**
 *
 * - alguém recebeu, ou não havia mais ninguém para receber (todos os tokens mortos, ou o
 *   cliente sem aparelho nenhum) — a linha fica `ENVIADO`;
 * - todos os envios falharam por motivo temporário — a linha **volta para `PENDENTE`** e o
 *   erro sobe, para a rodada seguinte tentar de novo;
 * - o aviso venceu há mais de {@link MAXIMO_DE_ATRASO_HORAS} — fecha sem enviar.
 *
 * **Cliente sem aparelho fecha como enviado, e isso é de propósito.** Hoje é o caso de todo
 * mundo: o `packages/app` não existe, então ninguém registrou dispositivo. Deixar a linha
 * pendente encheria a fila de avisos que nunca sairiam. A auditoria guarda `aparelhos: 0`,
 * então dá para separar depois o que foi entregue do que não tinha destino.
 *
 * **O push sai fora da transação.** Segurar uma aberta durante chamada de rede prende conexão
 * do pool pelo tempo do terceiro.
 */
@injectable()
export class EnviarLembreteDeVisita extends Handler<
	typeof EnviarLembreteDeVisitaInputSchema,
	typeof EnviarLembreteDeVisitaOutputSchema
> {
	readonly name = 'enviar_lembrete_de_visita'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = EnviarLembreteDeVisitaInputSchema
	readonly outputSchema = EnviarLembreteDeVisitaOutputSchema

	constructor(
		private readonly dispositivos: DispositivoRepository,
		private readonly lembretes: LembreteRepository,
		private readonly push: PushProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const vazio = { aparelhos: 0, entregues: 0, atrasado: false, reivindicado: false }

		/** Antes de qualquer efeito externo: ou esta execução é dona do aviso, ou ela sai. */
		if (!(await this.lembretes.reivindicar(input.lembreteId, new Date(), input.limiteDaReivindicacao))) {
			return vazio
		}

		const atrasado = input.atrasoHoras > MAXIMO_DE_ATRASO_HORAS
		const aparelhos = atrasado ? [] : await this.dispositivos.doCliente(input.clienteId)
		let entregues = 0
		let falhasTemporarias = 0

		if (!atrasado && aparelhos.length > 0) {
			const { titulo, corpo } = texto(input.tipo, input.inicioEm, input.motivo)

			for (const aparelho of aparelhos) {
				try {
					const resultado = await this.push.enviar({
						token: aparelho.token,
						titulo,
						corpo,
						dados: { visitaId: input.visitaId, tipo: input.tipo },
					})

					if (resultado === 'TOKEN_MORTO') await this.dispositivos.descartar(aparelho.token)
					else entregues += 1
				} catch (erro) {
					falhasTemporarias += 1
					console.error('lembrete de visita: falha no push', { lembreteId: input.lembreteId, erro })
				}
			}
		}

		/** Só sobrou falha temporária: devolve o aviso à fila e deixa a rotina contar a falha. */
		if (falhasTemporarias > 0 && entregues === 0) {
			await this.lembretes.devolverParaFila(input.lembreteId)
			throw new Error(`lembrete ${input.lembreteId}: ${falhasTemporarias} envio(s) falharam`)
		}

		return this.withTransaction(ctx, async tx => {
			await this.lembretes.concluir(input.lembreteId, new Date(), tx)
			await this.auditar(tx, ctx, {
				entidade: 'visita',
				entidadeId: input.visitaId,
				clienteId: input.clienteId,
				dados: { tipo: input.tipo, aparelhos: aparelhos.length, entregues, atrasado },
			})

			return { aparelhos: aparelhos.length, entregues, atrasado, reivindicado: true }
		})
	}
}

import { ehDoChat } from '@atendimento/enums'
import type { ApplicationErrors } from '@atendimento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConversaRepository } from '@atendimento/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead, OrigemDoLead } from '@lead/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** O `varchar` do `lead.anuncio`. */
const TAMANHO_DO_ANUNCIO = 120
/** O `varchar` do `lead.observacao`. */
const TAMANHO_DA_OBSERVACAO = 500

/** O resumo da Duda na frente e a nota que o lead já tinha depois, cortada no fim para caber (review da Vigia na #417). */
function comANotaAnterior(resumo: string, anterior: string | null): string {
	const junto = anterior ? `${resumo}\nAntes: ${anterior}` : resumo
	return junto.length > TAMANHO_DA_OBSERVACAO ? `${junto.slice(0, TAMANHO_DA_OBSERVACAO - 1)}…` : junto
}

export const EntregarLeadInputSchema = z.object({
	conversaId: z.uuid(),
	/** A conversa passou para a equipe com nome e WhatsApp: o lead nasce, e a conversa fica com a equipe (D-28). */
	passagem: z.literal(true).optional(),
})
export const EntregarLeadOutputSchema = z.object({ leadId: z.string().nullable(), novo: z.boolean() })

/**
 * O lead da conversa qualificada, na fila do Gerente ("O lead no Hub" da spec): `NOVO`, sem cliente, de origem
 * `INSTAGRAM` (`SITE`, no chat), com o anúncio e o resumo da qualificação na observação (D-6, D-18). O mesmo WhatsApp já na fila é o mesmo
 * lead (`LeadRepository.capturar`), e a observação dele só é preenchida se estiver vazia. O lead parado como
 * `SEM_POSSIBILIDADE` volta à fila como `NOVO`, com o resumo da Duda (D-29).
 *
 * Só roda dentro da transação da rodada (`ctx.tx`), com a conversa travada: o lead e a conversa em `ENTREGUE` gravam juntos
 * ou não gravam. `publico` porque quem chama é o `Responder`, sem sessão; nunca entra em rota.
 */
@injectable()
export class EntregarLead extends Handler<typeof EntregarLeadInputSchema, typeof EntregarLeadOutputSchema> {
	readonly name = 'entregar_lead'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EntregarLeadInputSchema
	readonly outputSchema = EntregarLeadOutputSchema

	constructor(
		private readonly conversas: ConversaRepository,
		private readonly leads: LeadRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const tx = ctx.tx
		if (!tx) throw new BaseError<ApplicationErrors>('ENTREGA_FORA_DA_RODADA')
		const lida = await this.conversas.findById(input.conversaId, tx)
		const conversa = lida && (await this.conversas.findByContatoForUpdate(lida.canal, lida.contato, tx))
		if (!conversa) throw new BaseError<ApplicationErrors>('CONVERSA_NAO_ENCONTRADA')

		if (!input.passagem) conversa.exigirEntregavel()
		const { nome, telefone } = conversa.qualificacao
		const observacao = conversa.qualificacao.resumo()
		const anuncio = conversa.anuncioId
			? [conversa.anuncioId, conversa.anuncioTitulo].filter(Boolean).join(' · ').slice(0, TAMANHO_DO_ANUNCIO)
			: null
		const recebido = Lead.capturar({
			nome: nome ?? '',
			telefone: telefone ?? '',
			observacao,
			origem: ehDoChat(conversa.canal) ? OrigemDoLead.SITE : OrigemDoLead.INSTAGRAM,
			anuncio,
		})
		const gravado = await this.leads.capturar(recebido, tx)
		const novo = gravado.id.value === recebido.id.value
		// no chat ninguém prova que o WhatsApp é seu: o lead que já existe fica como está, e a conversa não se liga a ele.
		// Senão o anônimo reabria o lead parado de outra pessoa e entrava na cópia dos dados dela (Vigia na #426)
		if (ehDoChat(conversa.canal) && !novo) {
			await this.auditar(tx, ctx, {
				entidade: 'conversa',
				entidadeId: conversa.id.value,
				clienteId: null,
				dados: { novo: false, jaExistia: true },
			})
			return { leadId: null, novo: false }
		}
		const voltouAFila = gravado.estado === EstadoLead.SEM_POSSIBILIDADE
		if (voltouAFila) {
			// D-29: a pessoa voltou a procurar a DW; o lead volta à fila com o resumo da Duda
			gravado.voltarPelaDuda()
			await this.leads.save(gravado, tx)
			await this.leads.gravarResponsavel(gravado, tx)
			await this.leads.trocarObservacao(
				gravado.id.value,
				comANotaAnterior(observacao, gravado.observacao),
				tx,
			)
		} else if (!novo && observacao) {
			await this.leads.completarObservacao(gravado.id.value, observacao, tx)
		}
		if (input.passagem) conversa.leadDaPassagem(gravado.id.value)
		else conversa.entregue(gravado.id.value)
		await this.conversas.save(conversa, tx)

		await this.auditar(tx, ctx, {
			entidade: 'conversa',
			entidadeId: conversa.id.value,
			clienteId: null,
			dados: {
				novo,
				...(voltouAFila ? { voltouAFila: true as const } : {}),
				...(input.passagem ? { passagem: true as const } : {}),
			},
		})
		return { leadId: gravado.id.value, novo }
	}
}

import type { ApplicationErrors } from '@atendimento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConversaRepository } from '@atendimento/repositories'
import { Lead } from '@lead/entities'
import { OrigemDoLead } from '@lead/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** O `varchar` do `lead.anuncio`. */
const TAMANHO_DO_ANUNCIO = 120

export const EntregarLeadInputSchema = z.object({ conversaId: z.uuid() })
export const EntregarLeadOutputSchema = z.object({ leadId: z.string(), novo: z.boolean() })

/**
 * O lead da conversa qualificada, na fila do Gerente ("O lead no Hub" da spec): `NOVO`, sem cliente, de origem
 * `INSTAGRAM`, com o anúncio e o resumo da qualificação na observação (D-6, D-18). O mesmo WhatsApp já na fila é o mesmo
 * lead (`LeadRepository.capturar`), e a observação dele só é preenchida se estiver vazia.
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

		conversa.exigirEntregavel()
		const { nome, telefone } = conversa.qualificacao
		const observacao = conversa.qualificacao.resumo()
		const anuncio = conversa.anuncioId
			? [conversa.anuncioId, conversa.anuncioTitulo].filter(Boolean).join(' · ').slice(0, TAMANHO_DO_ANUNCIO)
			: null
		const recebido = Lead.capturar({
			nome: nome ?? '',
			telefone: telefone ?? '',
			observacao,
			origem: OrigemDoLead.INSTAGRAM,
			anuncio,
		})
		const gravado = await this.leads.capturar(recebido, tx)
		const novo = gravado.id.value === recebido.id.value
		if (!novo && observacao) await this.leads.completarObservacao(gravado.id.value, observacao, tx)
		conversa.entregue(gravado.id.value)
		await this.conversas.save(conversa, tx)

		await this.auditar(tx, ctx, {
			entidade: 'conversa',
			entidadeId: conversa.id.value,
			clienteId: null,
			dados: { novo },
		})
		return { leadId: gravado.id.value, novo }
	}
}

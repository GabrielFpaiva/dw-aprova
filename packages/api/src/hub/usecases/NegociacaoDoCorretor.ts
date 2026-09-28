// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { etapaNegociacao, etapaProcesso } from '@shared/db/drizzle/schema'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { DetalheDaNegociacaoOutputSchema } from './DetalheDaNegociacao'

export const NegociacaoDoCorretorInputSchema = z.object({ id: z.uuid() })

export const NegociacaoDoCorretorOutputSchema = DetalheDaNegociacaoOutputSchema.extend({
	/** A etapa crua: a `situacao` derivada some sob um pedido antigo, e os botões dependem dela. */
	etapa: z.enum(etapaNegociacao.enumValues),
	/** Completo — é a carteira dele — para o WhatsApp. */
	telefone: z.string().nullable(),
	financiamento: z
		.object({
			processoId: z.string(),
			correspondente: z.string().nullable(),
			etapa: z.enum(etapaProcesso.enumValues),
			parcelaEstimada: z.string().nullable(),
			entrada: z.string().nullable(),
			atualizadoEm: z.date(),
			/** A vigente; "Ver PDF" e "Baixar PDF" vão por `POST /simulacoes/:id/pdf`. */
			simulacao: z
				.object({
					id: z.string(),
					registradaEm: z.date(),
					dataSimulacao: z.string().nullable(),
					temPdf: z.boolean(),
				})
				.nullable(),
			inconformidade: z.object({ retornoId: z.string(), texto: z.string(), criadaEm: z.date() }).nullable(),
		})
		.nullable(),
	/** Os tipos obrigatórios que faltam para a "documentação anexada"; vazio, pode sinalizar. */
	documentacaoQueFalta: z.array(z.string()),
	pendencia: z
		.object({
			documentoId: z.string(),
			criadaPor: z.string().nullable(),
			criadaEm: z.date(),
			texto: z.string(),
		})
		.nullable(),
})

/**
 * B08 · Corretor — a negociação dele. É a A06 recortada na carteira, mais os dois blocos que só
 * esta tela mostra: o que o correspondente registrou na Caixa e a pendência aberta com o corretor.
 *
 * Negociação de outro corretor responde `NEGOCIACAO_NAO_ENCONTRADA`, como o resto do Hub.
 */
@injectable()
export class NegociacaoDoCorretor extends Handler<
	typeof NegociacaoDoCorretorInputSchema,
	typeof NegociacaoDoCorretorOutputSchema
> {
	readonly name = 'hub_negociacao_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = NegociacaoDoCorretorInputSchema
	readonly outputSchema = NegociacaoDoCorretorOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lida = await this.leituras.negociacaoDoCorretor(ctx.usuario!.id, input.id)
		if (!lida) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA')
		return lida
	}
}

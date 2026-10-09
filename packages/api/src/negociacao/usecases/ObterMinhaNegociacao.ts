import { PreferenciaAndar } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import type { ApplicationErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterMinhaNegociacaoInputSchema = z.object({})

/**
 * O que o app mostra, e nada além: etapa, unidade, valor e quando mudou pela última vez. O valor é o
 * da unidade até o contrato e, dele em diante, o VGV que a assinatura gravou.
 *
 * Sem correspondente, sem corretor, sem id de interesse. O cliente vê o que veria numa
 * conversa com o corretor — o resto é organização interna da imobiliária.
 */
export const ObterMinhaNegociacaoOutputSchema = z.object({
	id: z.string(),
	etapa: z.enum(EtapaNegociacao),
	/** O prédio e a preferência de andar (task 93). A unidade só a negociação de antes tem. */
	empreendimentoId: z.string().nullable(),
	preferenciaAndar: z.enum(PreferenciaAndar).nullable(),
	unidadeId: z.string().nullable(),
	bloco: z.string().nullable(),
	numero: z.string().nullable(),
	/** O VGV depois do contrato; antes, o valor da unidade (a de antes) ou o do empreendimento, se informado. */
	valor: z.string().nullable(),
})

@injectable()
export class ObterMinhaNegociacao extends Handler<
	typeof ObterMinhaNegociacaoInputSchema,
	typeof ObterMinhaNegociacaoOutputSchema
> {
	readonly name = 'obter_minha_negociacao'
	readonly auditoria = 'somente-leitura'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = ObterMinhaNegociacaoInputSchema
	readonly outputSchema = ObterMinhaNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
		private readonly empreendimentos: EmpreendimentoRepository,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		/** Uma só, e é o índice único parcial de `cliente_id` que garante isso. */
		const negociacao = await this.negociacoes.findAtivaDoCliente(ctx.clienteId, ctx.tx)
		if (!negociacao) {
			throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCONTRADA')
		}

		const base = {
			id: negociacao.id.value,
			etapa: negociacao.etapa,
			empreendimentoId: negociacao.empreendimentoId?.value ?? null,
			preferenciaAndar: negociacao.preferenciaAndar,
		}
		if (!negociacao.unidadeId) {
			const empreendimento = negociacao.empreendimentoId
				? await this.empreendimentos.findById(negociacao.empreendimentoId.value, ctx.tx)
				: null
			return {
				...base,
				unidadeId: null,
				bloco: null,
				numero: null,
				valor: negociacao.venda?.vgv ?? empreendimento?.valor ?? null,
			}
		}

		const unidadeId = negociacao.unidadeId.value
		const unidade = await this.unidades.findById(unidadeId, ctx.tx)
		if (!unidade) throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId })

		return {
			...base,
			empreendimentoId: unidade.empreendimentoId.value,
			unidadeId: unidade.id.value,
			bloco: unidade.bloco,
			numero: unidade.numero,
			// Depois do contrato, o VGV congelado (task 70): o preço de hoje da unidade não é o da venda.
			valor: negociacao.venda?.vgv ?? unidade.valor,
		}
	}
}

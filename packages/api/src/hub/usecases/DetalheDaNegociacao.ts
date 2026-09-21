// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub, PASSOS_DA_JORNADA } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { NegociacaoNaListaSchema } from './ListaDeNegociacoes'

export const DetalheDaNegociacaoInputSchema = z.object({ id: z.uuid() })

export const DetalheDaNegociacaoOutputSchema = z.object({
	negociacao: NegociacaoNaListaSchema.extend({ iniciadaEm: z.date() }),
	jornada: z.array(
		z.object({
			passo: z.enum(PASSOS_DA_JORNADA),
			estado: z.enum(['feito', 'atual', 'futuro']),
			em: z.date().nullable(),
			detalhe: z.string().nullable(),
		}),
	),
	solicitacao: z
		.object({
			id: z.string(),
			negociacaoId: z.string(),
			tipo: z.enum(['TROCA_DE_UNIDADE', 'CANCELAMENTO']),
			cliente: z.string(),
			unidadeAtual: z.string(),
			unidadeNova: z.string().nullable(),
			motivo: z.string(),
			solicitante: z.string(),
			criadaEm: z.date(),
		})
		.nullable(),
	unidade: z.object({
		empreendimentoId: z.string(),
		empreendimento: z.string(),
		bloco: z.string(),
		numero: z.string(),
		andar: z.number(),
		quartos: z.number(),
		metragem: z.string(),
		desdeEm: z.date(),
	}),
})

/** A06 · Negociação: detalhe, com o pedido pendente em destaque. */
@injectable()
export class DetalheDaNegociacao extends Handler<
	typeof DetalheDaNegociacaoInputSchema,
	typeof DetalheDaNegociacaoOutputSchema
> {
	readonly name = 'hub_detalhe_da_negociacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DetalheDaNegociacaoInputSchema
	readonly outputSchema = DetalheDaNegociacaoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		const detalhe = await this.leituras.detalheDaNegociacao(input.id)
		if (!detalhe) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA', { id: input.id })
		return detalhe
	}
}

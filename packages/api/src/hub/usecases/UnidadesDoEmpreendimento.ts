// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DE_UNIDADE, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const UnidadesDoEmpreendimentoInputSchema = z.object({
	empreendimentoId: z.uuid(),
	estado: z.enum(ESTADOS_DE_UNIDADE).optional(),
})

export const UnidadesDoEmpreendimentoOutputSchema = z.object({
	empreendimento: z.object({ id: z.string(), nome: z.string(), publicado: z.boolean() }),
	contagem: z.object({
		TODAS: z.number(),
		...Object.fromEntries(ESTADOS_DE_UNIDADE.map(e => [e, z.number()])),
	} as Record<'TODAS' | (typeof ESTADOS_DE_UNIDADE)[number], z.ZodNumber>),
	unidades: z.array(
		z.object({
			id: z.string(),
			bloco: z.string(),
			numero: z.string(),
			andar: z.number(),
			quartos: z.number(),
			metragem: z.string(),
			valor: z.string(),
			estado: z.enum(ESTADOS_DE_UNIDADE),
			acao: z.enum(['BLOQUEAR', 'LIBERAR']).nullable(),
		}),
	),
})

/** A10 · Unidades do empreendimento: o estoque individual. */
@injectable()
export class UnidadesDoEmpreendimento extends Handler<
	typeof UnidadesDoEmpreendimentoInputSchema,
	typeof UnidadesDoEmpreendimentoOutputSchema
> {
	readonly name = 'hub_unidades_do_empreendimento'
	readonly auditoria = 'somente-leitura'
	/**
	 * O corretor lê o estoque (B10), mas só lê: quem bloqueia e libera unidade é o Gerente, e
	 * esses usecases recusam o papel dele na porta deles.
	 */
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = UnidadesDoEmpreendimentoInputSchema
	readonly outputSchema = UnidadesDoEmpreendimentoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	/** Pré-lançamento responde ao corretor como inexistente, como na B10 (decisões da supertask de 29/09, item 3). */
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lidas = await this.leituras.unidades(input.empreendimentoId, input.estado)
		if (!lidas || (ctx.usuario?.papel === Papel.CORRETOR && !lidas.empreendimento.publicado))
			throw new BaseError('EMPREENDIMENTO_NAO_ENCONTRADO', { id: input.empreendimentoId })
		return lidas
	}
}

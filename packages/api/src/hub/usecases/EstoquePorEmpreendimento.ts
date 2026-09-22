// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EstoquePorEmpreendimentoInputSchema = z.object({})

export const EstoquePorEmpreendimentoOutputSchema = z.object({
	indicadores: z.object({
		unidades: z.number(),
		disponiveis: z.number(),
		emNegociacao: z.number(),
		reservadas: z.number(),
		vendidasNoMes: z.number(),
		vendidasNoTotal: z.number(),
	}),
	empreendimentos: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			unidades: z.number(),
			disponiveis: z.number(),
			emNegociacao: z.number(),
			reservadas: z.number(),
			vendidas: z.number(),
			bloqueadas: z.number(),
			publicado: z.boolean(),
		}),
	),
	bloqueadas: z.array(
		z.object({ id: z.string(), unidade: z.string(), motivo: z.string().nullable(), desdeEm: z.date() }),
	),
})

/** A09 · Imóveis: o estoque por empreendimento. Também o perfil do estoque (ADMIN_IMOVEIS). */
@injectable()
export class EstoquePorEmpreendimento extends Handler<
	typeof EstoquePorEmpreendimentoInputSchema,
	typeof EstoquePorEmpreendimentoOutputSchema
> {
	readonly name = 'hub_estoque_por_empreendimento'
	readonly auditoria = 'somente-leitura'
	/**
	 * O corretor lê o estoque (B10), mas só lê: quem bloqueia e libera unidade é o administrador
	 * de imóveis, e esses usecases recusam o papel dele na porta deles.
	 */
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.ADMIN_IMOVEIS, Papel.CORRETOR] as const
	readonly inputSchema = EstoquePorEmpreendimentoInputSchema
	readonly outputSchema = EstoquePorEmpreendimentoOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(): Promise<this['output']> {
		return this.leituras.estoque(this.relogio.agora())
	}
}

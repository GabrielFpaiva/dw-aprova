// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000

export const TrilhaDeAuditoriaInputSchema = z.object({
	/** Período; o padrão é a última semana, como o filtro do pen abre. */
	de: z.coerce.date().optional(),
	ate: z.coerce.date().optional(),
	autorId: z.uuid().optional(),
	/**
	 * Os papéis de hoje e os de admin de antes da fase 2: a migration 0036 não toca
	 * `evento_auditoria`, que guarda o papel da época.
	 */
	papel: z.enum([...PAPEIS_INTERNOS, 'ADMIN_GERAL', 'ADMIN_IMOVEIS']).optional(),
})

export const TrilhaDeAuditoriaOutputSchema = z.object({
	total: z.number(),
	eventos: z.array(
		z.object({
			id: z.string(),
			em: z.date(),
			acao: z.string(),
			entidade: z.string(),
			entidadeId: z.string(),
			autor: z.string().nullable(),
			papel: z.string().nullable(),
			cliente: z.string().nullable(),
			dados: z.record(z.string(), z.unknown()),
		}),
	),
})

/**
 * A12 · Auditoria: o registro imutável, em leitura. É o "repositório de leitura" que a spec da
 * auditoria (2026-09-18) deixou fora do escopo dela.
 */
@injectable()
export class TrilhaDeAuditoria extends Handler<
	typeof TrilhaDeAuditoriaInputSchema,
	typeof TrilhaDeAuditoriaOutputSchema
> {
	readonly name = 'hub_trilha_de_auditoria'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.DONO] as const
	readonly inputSchema = TrilhaDeAuditoriaInputSchema
	readonly outputSchema = TrilhaDeAuditoriaOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		const ate = input.ate ?? this.relogio.agora()
		const de = input.de ?? new Date(ate.getTime() - SEMANA_MS)
		return this.leituras.trilha({ de, ate, autorId: input.autorId, papel: input.papel })
	}
}

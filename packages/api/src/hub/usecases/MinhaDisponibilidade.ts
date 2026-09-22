// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { correspondenteDe } from './recorte'

export const MinhaDisponibilidadeInputSchema = z.object({})

export const MinhaDisponibilidadeOutputSchema = z.object({
	disponivel: z.boolean(),
	processosAtivos: z.number(),
	maiorCarga: z.boolean(),
	concluidosNoMes: z.number(),
	mediaConcluidosDaEquipe: z.number(),
	tempoMedioDeAnaliseDias: z.number().nullable(),
	equipe: z.array(z.object({ id: z.string(), nome: z.string(), processos: z.number(), voce: z.boolean() })),
})

/**
 * C06 · Disponibilidade: a carga dele contra a dos correspondentes ativos. Mudar a
 * disponibilidade é `DefinirDisponibilidade` (módulo equipe); aqui só se lê.
 */
@injectable()
export class MinhaDisponibilidade extends Handler<
	typeof MinhaDisponibilidadeInputSchema,
	typeof MinhaDisponibilidadeOutputSchema
> {
	readonly name = 'hub_minha_disponibilidade'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
	readonly inputSchema = MinhaDisponibilidadeInputSchema
	readonly outputSchema = MinhaDisponibilidadeOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.disponibilidade(this.relogio.agora(), correspondenteDe(ctx))
	}
}

// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { VisitasOutputSchema } from './VisitasDoCliente'

export const VisitasDaNegociacaoInputSchema = z.object({ id: z.uuid() })

/** Aba Visitas da negociação (B08): as visitas do interesse que virou esta negociação. */
@injectable()
export class VisitasDaNegociacao extends Handler<
	typeof VisitasDaNegociacaoInputSchema,
	typeof VisitasOutputSchema
> {
	readonly name = 'hub_visitas_da_negociacao'
	readonly auditoria = 'somente-leitura'
	/** O corretor lê a negociação dele (como a B08); o Gerente, qualquer uma. */
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = VisitasDaNegociacaoInputSchema
	readonly outputSchema = VisitasOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const visitas = await this.leituras.visitas(
			{ negociacaoId: input.id },
			quem.papel === Papel.CORRETOR ? quem.id : undefined,
		)
		if (!visitas) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA', { id: input.id })
		return { visitas }
	}
}

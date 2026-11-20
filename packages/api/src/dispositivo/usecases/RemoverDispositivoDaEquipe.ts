import type { ApplicationErrors } from '@dispositivo/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DispositivoDaEquipeRepository } from '@dispositivo/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RemoverDispositivoDaEquipeInputSchema = z.object({ token: z.string().min(1).max(4096) })

export const RemoverDispositivoDaEquipeOutputSchema = z.object({ removido: z.literal(true) })

/**
 * O Hub diz que aquele aparelho não é mais de quem está na sessão (sair da conta, desligar o aviso).
 * Apaga a linha, como `RemoverDispositivo`. Token de outra pessoa responde `DISPOSITIVO_NAO_ENCONTRADO`,
 * e não 403: 403 confirmaria que o token existe.
 */
@injectable()
export class RemoverDispositivoDaEquipe extends Handler<
	typeof RemoverDispositivoDaEquipeInputSchema,
	typeof RemoverDispositivoDaEquipeOutputSchema
> {
	readonly name = 'remover_dispositivo_da_equipe'
	readonly auditoria = 'registra'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = RemoverDispositivoDaEquipeInputSchema
	readonly outputSchema = RemoverDispositivoDaEquipeOutputSchema

	constructor(private readonly dispositivos: DispositivoDaEquipeRepository) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const usuarioId = ctx.usuario!.id

			const removido = await this.dispositivos.remover(usuarioId, input.token, tx)
			if (!removido) throw new BaseError<ApplicationErrors>('DISPOSITIVO_NAO_ENCONTRADO')

			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: usuarioId,
				clienteId: null,
				dados: { plataforma: removido.plataforma },
			})

			return { removido: true as const }
		})
	}
}

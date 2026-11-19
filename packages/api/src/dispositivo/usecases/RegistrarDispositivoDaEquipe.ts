// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DispositivoDaEquipeRepository } from '@dispositivo/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** Mesmo teto do aparelho do cliente: celular, tablet e web com folga, e o mais antigo cai. */
const MAXIMO_DE_APARELHOS = 5

export const RegistrarDispositivoDaEquipeInputSchema = z.object({
	token: z.string().min(1).max(4096),
	plataforma: z.enum(['ANDROID', 'IOS', 'WEB']),
})

export const RegistrarDispositivoDaEquipeOutputSchema = z.object({
	registrado: z.literal(true),
	/** Aparelhos antigos descartados por causa do teto. */
	podados: z.number(),
})

/**
 * O Hub diz onde quem está na sessão recebe push.
 *
 * **O usuário vem da sessão, nunca do corpo**: aceitar `usuarioId` deixaria qualquer um apontar o
 * próprio aparelho para a conta de outra pessoa e passar a receber os avisos dela. Pode chamar quem
 * usa o Hub (`PAPEIS_INTERNOS`); o cliente do app tem a própria rota.
 *
 * Registrar o mesmo token de novo é esperado (o FCM rotaciona e o app manda a cada sessão): reaponta e
 * carimba `visto_em`. Passar do teto descarta o de `visto_em` mais antigo, em vez de recusar o novo.
 * Tudo numa transação só, com a auditoria — que nunca leva o token, credencial de entrega.
 */
@injectable()
export class RegistrarDispositivoDaEquipe extends Handler<
	typeof RegistrarDispositivoDaEquipeInputSchema,
	typeof RegistrarDispositivoDaEquipeOutputSchema
> {
	readonly name = 'registrar_dispositivo_da_equipe'
	readonly auditoria = 'registra'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = RegistrarDispositivoDaEquipeInputSchema
	readonly outputSchema = RegistrarDispositivoDaEquipeOutputSchema

	constructor(private readonly dispositivos: DispositivoDaEquipeRepository) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const usuarioId = ctx.usuario!.id

			const reaproveitado = await this.dispositivos.registrar(usuarioId, input.token, input.plataforma, tx)
			const podados = await this.dispositivos.podarExcedentes(usuarioId, MAXIMO_DE_APARELHOS, tx)

			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: usuarioId,
				clienteId: null,
				dados: { plataforma: input.plataforma, reaproveitado, podados },
			})

			return { registrado: true as const, podados }
		})
	}
}

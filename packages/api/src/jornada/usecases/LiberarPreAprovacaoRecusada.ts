// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisoDaPreAprovacao } from './AvisoDaPreAprovacao'
import {
	DecisaoComMotivoInputSchema,
	DecisaoComMotivoOutputSchema,
	decidirPreAprovacao,
} from './decidirPreAprovacao'

/**
 * O Gerente libera a pré-aprovação recusada depois da conversa (task 29, frente 4, R3: a 05J promete "a conta fica
 * disponível depois dessa conversa"). Só o Gerente, com motivo, com a jornada recusada: vai a `CONTA_LIBERADA`, e o
 * cliente recebe o e-mail (R7).
 */
@injectable()
export class LiberarPreAprovacaoRecusada extends Handler<
	typeof DecisaoComMotivoInputSchema,
	typeof DecisaoComMotivoOutputSchema
> {
	readonly name = 'liberar_pre_aprovacao_recusada'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DecisaoComMotivoInputSchema
	readonly outputSchema = DecisaoComMotivoOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly aviso: AvisoDaPreAprovacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const { jornada, email } = await this.withTransaction(ctx, async tx => {
			const r = await decidirPreAprovacao(
				{ clientes: this.clientes, jornadas: this.jornadas },
				input.clienteId,
				usuario,
				j => j.liberadaDepoisDaRecusa(),
				tx,
			)
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: r.jornada.id.value,
				clienteId: input.clienteId,
				dados: { motivo: input.motivo },
			})
			return r
		})
		await this.aviso.enviar(email, 'LIBERADA')
		return { estado: jornada.estado }
	}
}

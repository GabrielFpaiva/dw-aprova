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
 * A recusa explícita da pré-aprovação (task 29, frente 4, decisão 3): o corretor da carteira ou o Gerente, com
 * motivo, com a jornada em análise. O motivo fica na auditoria (é de lá que o detalhe o lê). O cliente vê o explorar
 * com a faixa da recusa (task 85) e recebe o e-mail (R7).
 */
@injectable()
export class RecusarPreAprovacao extends Handler<
	typeof DecisaoComMotivoInputSchema,
	typeof DecisaoComMotivoOutputSchema
> {
	readonly name = 'recusar_pre_aprovacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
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
				j => j.preAprovacaoRecusada(),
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
		await this.aviso.enviar(email, 'RECUSADA')
		return { estado: jornada.estado }
	}
}

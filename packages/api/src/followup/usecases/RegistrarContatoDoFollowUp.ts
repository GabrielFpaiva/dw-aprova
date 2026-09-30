import { DesfechoDoContato, EstadoDoFollowUp } from '@followup/enums'
import type { ApplicationErrors } from '@followup/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { FollowUpRepository } from '@followup/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RegistrarContatoDoFollowUpInputSchema = z.object({
	id: z.uuid(),
	desfecho: z.enum(DesfechoDoContato),
})

export const RegistrarContatoDoFollowUpOutputSchema = z.object({
	estado: z.enum(EstadoDoFollowUp),
	/** O próximo contato agendado; null quando o contato encerrou o follow-up. */
	proximoContatoEm: z.string().nullable(),
	contatos: z.number(),
})

/**
 * O corretor falou com o cliente do follow-up (task 71): agenda o próximo, a 30 dias de hoje, ou
 * encerra (sem interesse, ou o cliente vai retomar). O corretor registra nos dele (`DONO_DO_FOLLOW_UP`);
 * o de outro é 404, como a carteira alheia. O Gerente registra em qualquer um.
 *
 * O follow-up é lido travado: o segundo clique espera o primeiro e vê o contato já contado (ou o
 * encerrado, 409). O retomado — o cliente voltou a negociar e a lista já não o mostra — é 409 sem
 * gravar: a tela relê e ele some. O relógio é lido depois da trava.
 */
@injectable()
export class RegistrarContatoDoFollowUp extends Handler<
	typeof RegistrarContatoDoFollowUpInputSchema,
	typeof RegistrarContatoDoFollowUpOutputSchema
> {
	readonly name = 'registrar_contato_do_follow_up'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = RegistrarContatoDoFollowUpInputSchema
	readonly outputSchema = RegistrarContatoDoFollowUpOutputSchema

	constructor(
		private readonly followUps: FollowUpRepository,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		return this.withTransaction(ctx, async tx => {
			const followUp = await this.followUps.findByIdTravado(input.id, tx)
			const naoEncontrado = () =>
				new BaseError<ApplicationErrors>('FOLLOW_UP_NAO_ENCONTRADO', { id: input.id })
			if (!followUp) throw naoEncontrado()
			if (quem.papel === Papel.CORRETOR && (await this.followUps.donoDe(input.id, tx)) !== quem.id) {
				throw naoEncontrado()
			}
			if (followUp.estaAtivo && (await this.followUps.retomado(input.id, tx))) {
				throw new BaseError<ApplicationErrors>('FOLLOW_UP_RETOMADO', { id: input.id })
			}

			followUp.registrarContato(input.desfecho, this.relogio.agora())
			await this.followUps.salvar(followUp, tx)

			const proximoContatoEm = followUp.estaAtivo ? followUp.proximoContatoEm : null
			await this.auditar(tx, ctx, {
				entidade: 'follow_up',
				entidadeId: input.id,
				clienteId: followUp.clienteId,
				dados: { desfecho: input.desfecho, proximoContatoEm, contatos: followUp.contatos },
			})
			return { estado: followUp.estado, proximoContatoEm, contatos: followUp.contatos }
		})
	}
}

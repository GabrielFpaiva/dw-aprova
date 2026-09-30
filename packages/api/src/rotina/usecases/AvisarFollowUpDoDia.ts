import { diaNoNegocio } from '@followup/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { FollowUpRepository } from '@followup/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
import type { ApplicationErrors } from '@rotina/errors'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { SinalOutputSchema } from './sinalizar'

export const AvisarFollowUpDoDiaInputSchema = z.object({ followUpId: z.uuid() })

/**
 * O aviso do follow-up que venceu (task 71): a rotina das 8 h manda o corretor falar com o cliente. Um
 * aviso por data de próximo contato — a chave é `avisado_para`, na linha do follow-up, lida travada: a
 * segunda execução simultânea espera e vê a data já avisada (`JA_SINALIZADO`, pulado). O follow-up
 * retomado ou encerrado entre a consulta e a trava também é pulado.
 *
 * A quem avisar é decidido aqui, pela regra da leitura (`donoDe`), e gravado em `dados.corretorId`: a
 * regra da notificação só lê. Sem corretor ativo, `null` — os Gerentes.
 */
@injectable()
export class AvisarFollowUpDoDia extends Handler<
	typeof AvisarFollowUpDoDiaInputSchema,
	typeof SinalOutputSchema
> {
	readonly name = 'avisar_follow_up_do_dia'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = AvisarFollowUpDoDiaInputSchema
	readonly outputSchema = SinalOutputSchema

	constructor(
		private readonly followUps: FollowUpRepository,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const followUp = await this.followUps.findByIdTravado(input.followUpId, tx)
			const hoje = diaNoNegocio(this.relogio.agora())
			if (!followUp?.precisaDeAviso(hoje) || (await this.followUps.retomado(input.followUpId, tx))) {
				throw new BaseError<ApplicationErrors>('JA_SINALIZADO', { followUpId: input.followUpId })
			}
			const corretorId = await this.followUps.donoDe(input.followUpId, tx)
			const proximoContatoEm = followUp.proximoContatoEm
			followUp.marcarAvisado()
			await this.followUps.salvar(followUp, tx)
			await this.auditar(tx, ctx, {
				entidade: 'follow_up',
				entidadeId: input.followUpId,
				clienteId: followUp.clienteId,
				dados: {
					proximoContatoEm,
					motivo: followUp.motivo,
					corretorId,
					atrasado: proximoContatoEm < hoje,
				},
			})
			return { sinalizado: true as const }
		})
	}
}

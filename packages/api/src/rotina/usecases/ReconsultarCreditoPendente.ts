import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ReconsultarCreditoPendenteInputSchema = z.object({})
/** As contagens de quando a rotina reconsultava; desde a task 58, sempre zero. */
export const ReconsultarCreditoPendenteOutputSchema = z.object({
	resolvidas: z.number(),
	falhas: z.number(),
	semJornada: z.number(),
	semEfeito: z.number(),
})

/**
 * **Sem efeito desde a task 58** (decisão 2 da supertask de 29/09: o Serasa sai do fluxo, desligado
 * e não apagado). Reconsultava, a cada 30 minutos, os CPFs que ficaram sem resposta do bureau e
 * aplicava o resultado na jornada; agora responde tudo zerado, sem ir ao bureau nem ler a fila.
 *
 * A rota fica porque o job `dw-reconsulta-de-credito` (migration 0030, `*\/30 * * * *`) continua no
 * `pg_cron` até ser tirado à mão (`select cron.unschedule('dw-reconsulta-de-credito');`) ou na
 * próxima migration: sem ela, cada disparo viraria um 404 no log. O `ConsultarCredito`, a tabela
 * `consulta_serasa` e o provider ficam para quando o bureau voltar ao fluxo.
 */
@injectable()
export class ReconsultarCreditoPendente extends Handler<
	typeof ReconsultarCreditoPendenteInputSchema,
	typeof ReconsultarCreditoPendenteOutputSchema
> {
	readonly name = 'reconsultar_credito_pendente'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = ReconsultarCreditoPendenteInputSchema
	readonly outputSchema = ReconsultarCreditoPendenteOutputSchema

	protected async handle(_input: this['input'], _ctx: ExecutionContext): Promise<this['output']> {
		return { resolvidas: 0, falhas: 0, semJornada: 0, semEfeito: 0 }
	}
}

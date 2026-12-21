import { EnvioDoLead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository, EnvioDoLeadRepository } from '@lead/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { encerrarEnvioDoDesativado } from './encerrarEnvioDoDesativado'

export const EnviarLeadPelaDistribuicaoInputSchema = z.object({
	leadId: z.uuid(),
	clienteId: z.uuid().nullable(),
	corretorId: z.uuid(),
	tentativa: z.number().int().positive(),
	doLink: z.boolean(),
	prazoMinutos: z.number().int().positive(),
	/** O envio aguardando do corretor desativado, que se encerra antes do prazo. */
	encerrarEnvioId: z.uuid().nullable(),
})

export const EnviarLeadPelaDistribuicaoOutputSchema = z.object({ envioId: z.string(), expiraEm: z.date() })

/**
 * A distribuição automática manda o lead a um corretor (08/12/2026): o envio sem pessoa por trás, com o prazo das regras.
 * O corretor aceita ou recusa como sempre (`AceitarLead`, `RecusarLead`) e é avisado como no envio da gerente.
 *
 * Só a rotina chama (`RodarDistribuicao`), dentro da transação em que ela travou o lead e decidiu o passo
 * (`proximoPassoDaDistribuicao`). O lead vai sem triagem: quem confere o nome é o corretor, na conversa, e o que a pessoa
 * contou à Duda está na conversa ligada ao lead.
 */
@injectable()
export class EnviarLeadPelaDistribuicao extends Handler<
	typeof EnviarLeadPelaDistribuicaoInputSchema,
	typeof EnviarLeadPelaDistribuicaoOutputSchema
> {
	readonly name = 'enviar_lead_pela_distribuicao'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = EnviarLeadPelaDistribuicaoInputSchema
	readonly outputSchema = EnviarLeadPelaDistribuicaoOutputSchema

	constructor(
		private readonly envios: EnvioDoLeadRepository,
		private readonly distribuicao: DistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const agora = new Date()
			const encerrado = await encerrarEnvioDoDesativado(input.encerrarEnvioId, agora, this.envios, tx)
			const envio = EnvioDoLead.pelaDistribuicao({
				leadId: input.leadId,
				corretorId: input.corretorId,
				agora,
				prazoMinutos: input.prazoMinutos,
			})
			await this.envios.insert(envio, tx)
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: input.leadId,
				clienteId: input.clienteId,
				dados: {
					envioId: envio.id.value,
					corretorId: input.corretorId,
					corretorNome: await this.distribuicao.nomeDe(input.corretorId, tx),
					expiraEm: envio.expiraEm.toISOString(),
					prazoMinutos: input.prazoMinutos,
					tentativa: input.tentativa,
					doLink: input.doLink,
					...(encerrado ? { encerrado } : {}),
				},
			})
			return { envioId: envio.id.value, expiraEm: envio.expiraEm }
		})
	}
}

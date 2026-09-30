// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { OrigemDoLead, TriagemDoLead } from '@lead/enums'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { correspondenteDe } from './recorte'

export const TriagensDoCorrespondenteInputSchema = z.object({})

export const TriagensDoCorrespondenteOutputSchema = z.object({
	leads: z.array(
		z.object({
			id: z.string(),
			/** O nome do cliente, ou o que a pessoa deixou na captura. */
			nome: z.string(),
			/**
			 * O CPF inteiro, só dígitos: é com ele que o correspondente olha o nome. Nulo no lead da captura,
			 * que ainda não tem CPF (ele pergunta pelo WhatsApp).
			 */
			cpf: z.string().nullable(),
			telefone: z.string().nullable(),
			origem: z.enum(OrigemDoLead).nullable(),
			delegadaEm: z.date(),
			/** A triagem anterior, quando o Gerente pediu uma segunda opinião. */
			triagem: z.enum(TriagemDoLead).nullable(),
		}),
	),
})

/**
 * Os leads cuja triagem o Gerente delegou a este correspondente (task 62, decisão 5), para o painel da
 * visão geral dele (C01). A régua é a da fila do Gerente (A02): o lead que saiu dela (negociação viva,
 * encerrado) sai daqui também, e as duas listas nunca discordam. A linha sai quando ele tria.
 */
@injectable()
export class TriagensDoCorrespondente extends Handler<
	typeof TriagensDoCorrespondenteInputSchema,
	typeof TriagensDoCorrespondenteOutputSchema
> {
	readonly name = 'hub_triagens_do_correspondente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
	readonly inputSchema = TriagensDoCorrespondenteInputSchema
	readonly outputSchema = TriagensDoCorrespondenteOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { leads: await this.leituras.triagensDoCorrespondente(correspondenteDe(ctx)) }
	}
}

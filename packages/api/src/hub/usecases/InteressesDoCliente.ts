// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DO_INTERESSE, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const InteressesDoClienteInputSchema = z.object({ id: z.uuid() })

export const InteressesDoClienteOutputSchema = z.object({
	interesses: z.array(
		z.object({
			id: z.string(),
			unidade: z.string(),
			/** Task 93: sem unidade, a preferência de andar e o valor do empreendimento. */
			unidadeId: z.string().nullable(),
			preferenciaAndar: z.string().nullable(),
			metragem: z.string().nullable(),
			valor: z.string().nullable(),
			estado: z.enum(ESTADOS_DO_INTERESSE),
			desdeEm: z.date(),
			atualizadoEm: z.date(),
			corretor: z.string().nullable(),
		}),
	),
})

/**
 * Aba Interesses do cliente (D05 e B16): todas as unidades em que ele manifestou interesse, vivas e
 * encerradas, do mais recente ao mais antigo. Só leitura — o atendimento é na B05.
 */
@injectable()
export class InteressesDoCliente extends Handler<
	typeof InteressesDoClienteInputSchema,
	typeof InteressesDoClienteOutputSchema
> {
	readonly name = 'hub_interesses_do_cliente'
	readonly auditoria = 'somente-leitura'
	/** O corretor lê o cliente da carteira dele; o Gerente, qualquer um (como o detalhe). */
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = InteressesDoClienteInputSchema
	readonly outputSchema = InteressesDoClienteOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const interesses = await this.leituras.interessesDoCliente(
			input.id,
			quem.papel === Papel.CORRETOR ? quem.id : undefined,
		)
		// Fora da carteira responde o mesmo que não existe, como o `DetalheDoCliente`.
		if (!interesses) throw new BaseError('CLIENTE_NAO_ENCONTRADO', { id: input.id })
		return { interesses }
	}
}

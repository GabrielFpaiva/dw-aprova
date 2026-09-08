import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarClientesInputSchema = z.object({})

export const ClienteResumoSchema = z.object({
	id: z.string(),
	cpf: z.string(),
	nome: z.string().nullable(),
	email: z.string().nullable(),
	telefone: z.string().nullable(),
	corretorId: z.string().nullable(),
})

export const ListarClientesOutputSchema = z.object({
	clientes: z.array(ClienteResumoSchema),
})

@injectable()
export class ListarClientes extends Handler<
	typeof ListarClientesInputSchema,
	typeof ListarClientesOutputSchema
> {
	readonly name = 'listar_clientes'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarClientesInputSchema
	readonly outputSchema = ListarClientesOutputSchema

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		/** `autorizar` já garantiu que existe usuário; o `!` documenta isso sem repetir a checagem. */
		const escopo = escopoDe(ctx.usuario!)
		const clientes = await this.clienteRepository.findMany(escopo, ctx.tx)

		return {
			clientes: clientes.map(cliente => ({
				id: cliente.id.value,
				cpf: cliente.cpf.value,
				nome: cliente.nome,
				email: cliente.email,
				telefone: cliente.telefone,
				corretorId: cliente.corretorId?.value ?? null,
			})),
		}
	}
}

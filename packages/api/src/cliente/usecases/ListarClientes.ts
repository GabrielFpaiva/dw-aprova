import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Papel } from '@shared/auth'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** `limite` e `offset` com default: quem não paginar recebe a primeira página, não a tabela. */
export const ListarClientesInputSchema = PaginaSchema

export const ClienteResumoSchema = z.object({
	id: z.string(),
	cpf: z.string(),
	nome: z.string().nullable(),
	email: z.string().nullable(),
	telefone: z.string().nullable(),
	corretorId: z.string().nullable(),
})

/**
 * A página volta na resposta para o Hub montar a próxima sem recalcular o que mandou. Não
 * há total: contar a tabela inteira a cada página custa uma segunda consulta, e a lista
 * acabou quando vierem menos que `limite`.
 */
export const ListarClientesOutputSchema = z.object({
	clientes: z.array(ClienteResumoSchema),
	limite: z.number(),
	offset: z.number(),
})

@injectable()
export class ListarClientes extends Handler<
	typeof ListarClientesInputSchema,
	typeof ListarClientesOutputSchema
> {
	readonly name = 'listar_clientes'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarClientesInputSchema
	readonly outputSchema = ListarClientesOutputSchema

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		/** `autorizar` já garantiu que existe usuário; o `!` documenta isso sem repetir a checagem. */
		const escopo = escopoDe(ctx.usuario!)
		const clientes = await this.clienteRepository.findMany(escopo, input, ctx.tx)

		return {
			limite: input.limite,
			offset: input.offset,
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

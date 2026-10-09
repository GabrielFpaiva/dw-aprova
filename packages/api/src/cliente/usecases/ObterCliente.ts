import { EstadoCivil } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ClienteResumoSchema } from './ListarClientes'

export const ObterClienteInputSchema = z.object({
	id: z.uuid(),
})

/**
 * O resumo da lista e, só no detalhe, o estado civil declarado (task 57) e a resposta do primeiro imóvel
 * (task 84); os dois nulos para quem não declarou.
 */
export const ObterClienteOutputSchema = ClienteResumoSchema.extend({
	estadoCivil: z.enum(EstadoCivil).nullable(),
	primeiroImovel: z.boolean().nullable(),
})

@injectable()
export class ObterCliente extends Handler<typeof ObterClienteInputSchema, typeof ObterClienteOutputSchema> {
	readonly name = 'obter_cliente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ObterClienteInputSchema
	readonly outputSchema = ObterClienteOutputSchema

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		/**
		 * Quem decide o alcance é o repositório, e não um `alcanca()` aqui: o correspondente
		 * alcança pela negociação atribuída a ele, que é consulta ao banco.
		 */
		const cliente = await this.clienteRepository.findNoEscopo(input.id, escopoDe(ctx.usuario!), ctx.tx)

		/**
		 * Fora do escopo responde o mesmo que não existe. Distinguir os dois casos contaria a
		 * um corretor que aquele CPF é cliente de outro — vazamento por mensagem de erro.
		 */
		if (!cliente) {
			throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
		}

		return {
			id: cliente.id.value,
			cpf: cliente.cpf.value,
			nome: cliente.nome,
			email: cliente.email,
			telefone: cliente.telefone,
			corretorId: cliente.corretorId?.value ?? null,
			estadoCivil: cliente.estadoCivil,
			primeiroImovel: cliente.primeiroImovel,
		}
	}
}

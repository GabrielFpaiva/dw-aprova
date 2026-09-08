import type { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ClienteRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Cliente | null>
	abstract findByCpf(cpf: string, tx?: Transaction): Promise<Cliente | null>
	abstract findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente[]>
	abstract save(cliente: Cliente, tx?: Transaction): Promise<void>
	/**
	 * Insere e devolve quem ficou na tabela: o cliente recebido, ou o que outra chamada
	 * simultânea já tinha gravado com o mesmo CPF.
	 *
	 * `IdentificarCliente` é a primeira tela pública e procura antes de inserir. Entre a
	 * procura e a inserção cabe outra chamada — um toque duplo, uma retentativa do app —, e
	 * a unicidade do CPF é do banco, não do `if`. Quem chega depois recebe o cliente que
	 * existe em vez de um 500.
	 */
	abstract insertOrFind(cliente: Cliente, tx?: Transaction): Promise<Cliente>
}

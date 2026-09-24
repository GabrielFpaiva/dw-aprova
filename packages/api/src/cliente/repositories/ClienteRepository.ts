import type { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ClienteRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Cliente | null>

	/**
	 * Trava a linha até o commit: a correção a pedido do titular lê o cadastro, decide o que mudou e
	 * grava — duas correções simultâneas não podem ler o mesmo antes.
	 */
	findByIdForUpdate(id: string, tx: Transaction): Promise<Cliente | null> {
		return this.findById(id, tx)
	}
	abstract findByCpf(cpf: string, tx?: Transaction): Promise<Cliente | null>
	/**
	 * A página é obrigatória: `findMany` sem teto devolve a tabela inteira, e esta tabela
	 * cresce por rota pública. Ordem estável por data de criação — sem `ORDER BY`, o Postgres
	 * não promete ordem nenhuma, e a página 2 pode repetir ou pular quem estava na 1.
	 */
	abstract findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Cliente[]>
	/**
	 * O cliente daquele id, **se** o escopo alcança. Existe porque o correspondente não
	 * alcança por carteira: a resposta dele depende de uma consulta à negociação, e um
	 * `alcanca()` fora do repositório não teria como fazê-la.
	 *
	 * Mesmo formato do `findById` do `LeadRepository`, que já resolvia assim.
	 */
	abstract findNoEscopo(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente | null>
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

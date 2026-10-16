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

	/**
	 * Só a trava (`FOR UPDATE`) da linha, sem montar o cliente: o recurso comum de quem abre lead e de
	 * quem inicia negociação para ele (review do Codex na #151). Cliente que não existe não trava nada.
	 */
	async travar(_id: string, _tx: Transaction): Promise<void> {}

	/**
	 * A trava de quem vai reescrever o cliente sem mexer na chave (`FOR NO KEY UPDATE`): serializa com o
	 * `travar` e com o `findByIdForUpdate` (#151), mas não com o `KEY SHARE` que a FK de um filho novo pede
	 * — a visita que o corretor antigo agenda ao mesmo tempo entra, em vez de fechar um ciclo com o aceite
	 * do envio, que trava o cliente e depois reescreve os interesses dele (review da #189).
	 */
	async travarSemChave(_id: string, _tx: Transaction): Promise<void> {}

	/**
	 * Trava a linha em modo compartilhado até o commit: quem cria filho copiando o corretor do
	 * cliente espera uma atribuição em andamento (`atribuirCorretorSeVazio`), e a atribuição espera
	 * o filho gravado, e então o leva junto (review da #84).
	 */
	findByIdCompartilhado(id: string, tx: Transaction): Promise<Cliente | null> {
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
	 * Dá corretor ao cliente só se ele ainda não tem (fase 2C, review da #80). Devolve se atribuiu.
	 * Um `update ... where corretor_id is null`, e não `save`: duas aberturas do app ao mesmo tempo
	 * escolheriam corretores diferentes, e o `save` da segunda sobrescreveria o da primeira.
	 * Leva junto o interesse vivo e a visita agendada do cliente que ainda estão sem corretor.
	 */
	abstract atribuirCorretorSeVazio(clienteId: string, corretorId: string, tx: Transaction): Promise<boolean>
	/**
	 * Insere e devolve quem ficou na tabela: o cliente recebido, ou o que outra chamada
	 * simultânea já tinha gravado com o mesmo CPF.
	 *
	 * O `VerificarCodigo` é quem cria o cliente desconhecido do app, depois do código certo, e procura antes de inserir. Entre a
	 * procura e a inserção cabe outra chamada — um toque duplo, uma retentativa do app —, e
	 * a unicidade do CPF é do banco, não do `if`. Quem chega depois recebe o cliente que
	 * existe em vez de um 500.
	 */
	abstract insertOrFind(cliente: Cliente, tx?: Transaction): Promise<Cliente>

	/**
	 * O aceite mais recente dos termos do app (task 29, frente 3). Sobrescreve só o mais antigo: dois desafios
	 * verificados fora de ordem não voltam o aceite no tempo (review do Codex na #272).
	 */
	abstract registrarAceiteDosTermos(
		clienteId: string,
		aceite: { versao: string; em: Date },
		tx: Transaction,
	): Promise<void>
}

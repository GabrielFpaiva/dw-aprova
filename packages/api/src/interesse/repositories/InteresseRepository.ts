import type { EscopoDeClientes } from '@cliente/objects'
import type { Interesse } from '@interesse/entities'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class InteresseRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Interesse | null>

	/**
	 * A mesma leitura com a linha travada (`FOR UPDATE`) até o commit. Todo caminho que muda a etapa
	 * do interesse lê por aqui: duas abas que mudam a etapa ao mesmo tempo se enfileiram, e a segunda
	 * confere a etapa que a primeira gravou (review da #133).
	 */
	abstract findByIdTravado(id: string, tx: Transaction): Promise<Interesse | null>

	/**
	 * Os interesses vivos daquele cliente. `IniciarNegociacao` usa para encerrar os outros:
	 * o cliente escolheu uma unidade, e manter as demais na fila do corretor produziria
	 * atendimento para uma decisão que já foi tomada.
	 */
	abstract findVivosDoCliente(clienteId: string, tx?: Transaction): Promise<Interesse[]>

	/**
	 * Os interesses vivos naquela unidade, de qualquer cliente. `IniciarNegociacao` encerra
	 * todos: a unidade saiu do estoque, e quem a queria precisa saber disso pela fila, não
	 * por uma visita marcada em imóvel vendido.
	 */
	abstract findVivosDaUnidade(unidadeId: string, tx?: Transaction): Promise<Interesse[]>

	/**
	 * A fila do Hub. Página obrigatória pelo mesmo motivo de `cliente`: a tabela cresce por
	 * rota pública, e listagem sem teto devolve a tabela inteira.
	 */
	abstract findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Interesse[]>

	abstract save(interesse: Interesse, tx?: Transaction): Promise<void>
}

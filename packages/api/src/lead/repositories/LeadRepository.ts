import type { EscopoDeClientes } from '@cliente/objects'
import type { Lead } from '@lead/entities'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class LeadRepository {
	/**
	 * A busca por id pede o escopo, como `findMany` já pedia. O lead não tem carteira própria
	 * — a carteira é a do cliente dele, e a do lead da captura é a do responsável (task 63) —, e quem carrega um lead para mudar de estado precisa
	 * da mesma pergunta que a listagem faz. Fora do escopo devolve `null`: para o usecase é
	 * indistinguível de não existir, que é o que impede o erro de contar a um corretor que
	 * aquele lead é de outro.
	 *
	 * É também a leitura de quem vai gravar: a implementação Drizzle trava a linha
	 * (`FOR UPDATE`), então transições concorrentes sobre o mesmo lead se enfileiram em vez
	 * de uma apagar a outra. Quem só quer ler usa `findByIdNoEscopo`.
	 */
	abstract findById(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead | null>
	/** Sem escopo, para quem já provou o alcance por outro caminho — e para os testes. */
	abstract findByIdNoEscopo(id: string, tx?: Transaction): Promise<Lead | null>
	abstract findByClienteId(clienteId: string, tx?: Transaction): Promise<Lead | null>
	/**
	 * O lead do cliente, travado (`FOR UPDATE`) até o commit: para quem muda o lead a partir do
	 * cliente, como o crédito aprovado que o libera. Sem a trava, um "Encerrar" ao mesmo tempo se
	 * perdia (review da #158). O mock não tem trava.
	 */
	findByClienteIdForUpdate(clienteId: string, tx: Transaction): Promise<Lead | null> {
		return this.findByClienteId(clienteId, tx)
	}
	/** Paginada e ordenada pelo mesmo motivo de `ClienteRepository.findMany`. */
	abstract findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Lead[]>
	abstract save(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * Grava só o responsável do lead da captura (task 63): o aceite do envio não é uma mudança do lead, e o
	 * "esperando desde" (`updated_at`) e o estado ficam como estavam — a pessoa espera há o mesmo tempo.
	 */
	abstract gravarResponsavel(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * Grava só a triagem e a delegação (task 62), sem tocar em `updated_at`: é dele que a A02 e a B02
	 * leem há quanto tempo o lead espera contato, e triar não é contato. O lead já existe.
	 */
	abstract salvarTriagem(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * Insere e devolve o lead que ficou na tabela: o recebido, ou o que outra chamada
	 * simultânea abriu antes para o mesmo cliente. Um lead por cliente é regra do banco —
	 * `cliente_id` é unique —, e `AbrirLead` compara os ids para saber qual dos dois foi.
	 */
	abstract insertOrFind(lead: Lead, tx?: Transaction): Promise<Lead>
	/**
	 * Grava o lead da captura (sem cliente) e devolve o que ficou na tabela: o recebido, ou o que já
	 * estava na fila com o mesmo telefone e ainda sem cliente (task 60). A origem do primeiro vale: é
	 * gravada uma vez só.
	 */
	abstract capturar(lead: Lead, tx?: Transaction): Promise<Lead>
}

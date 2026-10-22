import type { PreAnalise } from '@pre-analise/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * A pré-análise do cliente (task 106.5). Uma por cliente. Ordem de travas (E-9): `usuario` sempre antes de
 * `pre_analise`, e a `pre_analise` por último — quem a trava não lê `usuario` depois.
 */
export abstract class PreAnaliseRepository {
	abstract findDoCliente(clienteId: string, tx?: Transaction): Promise<PreAnalise | null>

	/** `for update`: a reavaliação trava por último e reconfere (E-9). */
	abstract findDoClienteForUpdate(clienteId: string, tx: Transaction): Promise<PreAnalise | null>

	/** As abertas deste correspondente, da mais antiga para a mais nova (`aberta_em`, `id`). */
	abstract findAbertasDoCorrespondente(correspondenteId: string, tx?: Transaction): Promise<PreAnalise[]>

	/**
	 * Quantas abertas cada um destes ids tem (a carga da escolha, E-6). Todo id pedido volta no mapa, com zero quando
	 * não tem nenhuma, como `ProcessosDoCorrespondente.contarAbertosPorCorrespondente`.
	 */
	abstract contarAbertasPorCorrespondente(ids: string[], tx?: Transaction): Promise<Map<string, number>>

	/**
	 * Dá a este correspondente todas as abertas sem correspondente (E-3b), a mais antiga primeiro, e devolve as que
	 * ganhou, nessa ordem. Escrita condicional: só muda a linha que segue aberta e sem dono no momento da trava, e trava
	 * na ordem fixa (`aberta_em`, `id`), então duas portas ao mesmo tempo não dão a mesma órfã a dois nem se travam.
	 */
	abstract atribuirOrfas(correspondenteId: string, tx: Transaction): Promise<PreAnalise[]>

	/**
	 * Grava a pré-análise nova só se o cliente ainda não tem uma, e diz se gravou: quem criou primeiro fica, sem violar
	 * o índice único (o que abortaria a transação de quem chama). Molde `JornadaRepository.iniciarSeAusente`.
	 */
	abstract criarSeAusente(preAnalise: PreAnalise, tx: Transaction): Promise<boolean>

	abstract save(preAnalise: PreAnalise, tx?: Transaction): Promise<void>
}

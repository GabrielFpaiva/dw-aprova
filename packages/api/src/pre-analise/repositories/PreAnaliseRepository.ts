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

	/** `for update` pelo id da pré-análise: a atribuição do Gerente (E-3b) trava por último e reconfere. */
	abstract findByIdForUpdate(id: string, tx: Transaction): Promise<PreAnalise | null>

	/** As abertas deste correspondente, da mais antiga para a mais nova (`aberta_em`, `id`). */
	abstract findAbertasDoCorrespondente(correspondenteId: string, tx?: Transaction): Promise<PreAnalise[]>

	/**
	 * Quantas abertas cada um destes ids tem (a carga da escolha, E-6). Todo id pedido volta no mapa, com zero quando
	 * não tem nenhuma, como `ProcessosDoCorrespondente.contarAbertosPorCorrespondente`.
	 */
	abstract contarAbertasPorCorrespondente(ids: string[], tx?: Transaction): Promise<Map<string, number>>

	/**
	 * O correspondente saiu (desativado ou sem o papel, E-11): as abertas dele ficam sem correspondente, e voltam as
	 * que ficaram órfãs, a mais antiga primeiro. A encerrada guarda quem a analisou (a reabertura confere se ele segue).
	 * Escrita condicional na ordem fixa (`aberta_em`, `id`): a linha que outra escrita está mudando espera o commit
	 * dela e só sai se ainda é dele. Quem chama já travou a linha do `usuario` (E-9: `usuario` antes de `pre_analise`).
	 */
	abstract orfanarAbertasDe(correspondenteId: string, tx: Transaction): Promise<PreAnalise[]>

	/**
	 * Grava a pré-análise nova só se o cliente ainda não tem uma, e diz se gravou: quem criou primeiro fica, sem violar
	 * o índice único (o que abortaria a transação de quem chama). Molde `JornadaRepository.iniciarSeAusente`.
	 */
	abstract criarSeAusente(preAnalise: PreAnalise, tx: Transaction): Promise<boolean>

	abstract save(preAnalise: PreAnalise, tx?: Transaction): Promise<void>
}

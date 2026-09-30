import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * A triagem de lead delegada a um correspondente (task 62), vista da equipe: quando ele sai ou deixa de
 * ser correspondente, o que estava com ele volta ao Gerente, na mesma transação. Sem isso o lead ficava
 * na lista de quem não a lê mais.
 */
export abstract class TriagensDelegadas {
	/** Encerra as delegações vivas a esta pessoa e devolve os ids dos leads, na ordem do id. */
	abstract devolverAoGerente(correspondenteId: string, tx?: Transaction): Promise<string[]>
}

import type { Transaction } from '@shared/types/UnitOfWork'
import type { Lembrete, LembreteDevido } from '@visita/objects'

/**
 * A fila de avisos devidos de uma visita.
 *
 * Porta própria, e não um método de `VisitaRepository`, porque o consumidor dela é outro
 * contexto: a task de notificações lê esta fila sem precisar saber o que é uma visita.
 */
export abstract class LembreteRepository {
	abstract agendar(visitaId: string, lembretes: LembreteDevido[], tx?: Transaction): Promise<void>

	/**
	 * Marca `CANCELADO`, não apaga. A linha cancelada é o registro de que aquele aviso
	 * existiu e foi retirado — e apagar tiraria da task de notificações a chance de
	 * perceber que ela chegou tarde num aviso que já não vale.
	 */
	abstract cancelarPendentes(visitaId: string, tx?: Transaction): Promise<void>

	abstract pendentesDaVisita(visitaId: string, tx?: Transaction): Promise<Lembrete[]>
}

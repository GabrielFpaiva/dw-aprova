import type { Preferencia } from '@shared/notificacao'
import type { Transaction } from '@shared/types/UnitOfWork'

/** O que a `G04` salva. Sem linha, quem lê aplica `PREFERENCIA_PADRAO`. */
export abstract class PreferenciaRepository {
	abstract buscar(usuarioId: string, tx?: Transaction): Promise<Preferencia | null>

	abstract salvar(usuarioId: string, preferencia: Preferencia, tx?: Transaction): Promise<void>
}

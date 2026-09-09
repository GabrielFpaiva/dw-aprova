import type { Transaction } from '@shared/types/UnitOfWork'

export interface RegistroDeRedistribuicao {
	readonly processoId: string
	/** Nulo quando o processo estava sem dono. */
	readonly origemId: string | null
	readonly destinoId: string
	readonly movidoPor: string
}

/**
 * O rastro de cada processo que trocou de correspondente.
 *
 * Append-only: não há `atualizar` nem `apagar`, e é de propósito. Linha de auditoria que se
 * edita deixa de servir para auditar.
 *
 * `EventoAuditoria` — o agregado consultável — é de outra sprint. Isto é o mesmo caminho que
 * o `lead` tomou com `motivo_liberacao`: rastro concreto agora, migrado depois.
 */
export abstract class RedistribuicaoRepository {
	abstract registrar(movimentos: RegistroDeRedistribuicao[], tx?: Transaction): Promise<void>
	abstract listarPorProcesso(processoId: string, tx?: Transaction): Promise<RegistroDeRedistribuicao[]>
}

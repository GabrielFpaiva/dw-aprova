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
 * Continua depois de `EventoAuditoria` existir: a carga do correspondente lê daqui, um
 * movimento por processo. A redistribuição também grava um evento da ação inteira em
 * `evento_auditoria` — spec `2026-09-18-auditoria-design.md`.
 */
export abstract class RedistribuicaoRepository {
	abstract registrar(movimentos: RegistroDeRedistribuicao[], tx?: Transaction): Promise<void>
	abstract listarPorProcesso(processoId: string, tx?: Transaction): Promise<RegistroDeRedistribuicao[]>
}

import { Papel } from '@shared/auth/Papel'

/**
 * Quem registra e atende pedido do titular: o Gerente (spec `2026-09-23-hub-sem-admin-design.md`).
 * Mora numa constante só para uma troca de papel ser esta linha, e não uma busca nos usecases,
 * nas leituras e nos testes.
 */
export const QUEM_ATENDE_O_TITULAR = [Papel.GERENTE] as const

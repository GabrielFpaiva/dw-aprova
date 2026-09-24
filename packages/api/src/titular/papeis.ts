import { Papel } from '@shared/auth/Papel'

/**
 * Quem registra e atende pedido do titular: hoje o administrador geral. Na fase 2 da spec
 * `2026-09-23-hub-sem-admin-design.md` o papel vira o Dono — a troca é esta linha, e não uma
 * busca por `Papel.ADMIN_GERAL` nos usecases, nas leituras e nos testes.
 */
export const QUEM_ATENDE_O_TITULAR = [Papel.ADMIN_GERAL] as const

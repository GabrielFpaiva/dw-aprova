import { Papel } from '@shared/auth/Papel'

/**
 * Quem vê e edita as regras operacionais da `G05`. Hoje o administrador geral; na fase 2 da spec
 * `2026-09-23-hub-sem-admin-design.md` passa a ser o Dono. Mora numa constante só para essa troca
 * ser uma linha — os usecases e os testes do módulo leem daqui, sem repetir o papel.
 */
export const QUEM_CONFIGURA = [Papel.ADMIN_GERAL] as const

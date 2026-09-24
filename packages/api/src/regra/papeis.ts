import { Papel } from '@shared/auth/Papel'

/**
 * Quem vê e edita as regras operacionais da `G05`: o Dono (spec
 * `2026-09-23-hub-sem-admin-design.md`). Mora numa constante só para uma troca de papel ser uma
 * linha — os usecases e os testes do módulo leem daqui, sem repetir o papel.
 */
export const QUEM_CONFIGURA = [Papel.DONO] as const

import { Papel } from '@shared/auth/Papel'

/**
 * O Gerente da spec `2026-09-23-hub-sem-admin-design.md`: o único que cancela em
 * `CONTRATO_ASSINADO` (decisão 7a). Os usecases do módulo leem daqui, sem repetir o papel (o molde
 * de `regra/papeis.ts`).
 */
export const PAPEL_DO_GERENTE = Papel.GERENTE

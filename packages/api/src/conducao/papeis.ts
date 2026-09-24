import { Papel } from '@shared/auth/Papel'

/**
 * Quem faz, na fase 1 da spec `2026-09-23-hub-sem-admin-design.md`, o papel do Dono: o
 * administrador geral. É o único que cancela em `CONTRATO_ASSINADO` (decisão 7a). A fase 2 cria
 * `Papel.DONO` e troca esta linha — os usecases e os testes do módulo leem daqui, sem repetir o
 * papel (o molde de `regra/papeis.ts`).
 */
export const PAPEL_DO_DONO = Papel.ADMIN_GERAL

import type { Perfil } from './perfil'

/**
 * Quem vê e edita as regras operacionais da G05 — o espelho de `QUEM_CONFIGURA`, em
 * `packages/api/src/regra/papeis.ts`: o Gerente (spec `2026-09-23-hub-sem-admin-design.md`).
 */
export const QUEM_CONFIGURA_AS_REGRAS: Perfil['papel'][] = ['GERENTE']

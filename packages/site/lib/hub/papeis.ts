import type { Perfil } from './perfil'

/**
 * Quem vê e edita as regras operacionais da G05 — o espelho de `QUEM_CONFIGURA`, em
 * `packages/api/src/regra/papeis.ts`. Hoje o administrador geral; na fase 2 da spec
 * `2026-09-23-hub-sem-admin-design.md` passa a ser o Dono, e a troca é esta linha e a da API.
 */
export const QUEM_CONFIGURA_AS_REGRAS: Perfil['papel'][] = ['ADMIN_GERAL']

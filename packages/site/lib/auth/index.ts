/**
 * Cliente de auth das 5 telas do Hub — wrapper fino sobre o `@supabase/supabase-js`.
 *
 * Login, MFA e recuperação de senha são 100% client-side contra o Supabase Auth; a API do
 * backend (packages/api) nunca participa desses três fluxos, só valida o JWT depois (ver
 * docs/superpowers/specs/2026-09-09-usuario-e-equipe-design.md). A única ida à nossa API é a do
 * `entrar()`, que lê `/equipe/me` logo depois da senha para a conta desativada ir ao aviso antes do
 * 2FA (task 106.9, D-15).
 *
 * Um arquivo por responsabilidade, igual ao resto do projeto:
 * - `cliente.ts` — singleton do `SupabaseClient` de browser.
 * - `erros.ts` — `AuthErrors` e a tradução dos erros do Supabase.
 * - `login.ts` — tela 01.
 * - `mfa.ts` — telas 02 (challenge/verify) e 04b (enroll).
 * - `recuperacao-senha.ts` — tela 03.
 * - `sair.ts` — encerrar a sessão, de qualquer tela do Hub.
 *
 * Nenhuma tela é implementada aqui — só funções puras que a UI consome.
 */
export { obterClienteAuth } from './cliente'
export { EXIGIR_2FA } from './config'
export { type AuthErrors, traduzirErroAuth } from './erros'
export { entrar, type ResultadoEntrar } from './login'
export {
	confirmarCodigoMfa,
	confirmarEnrollMfa,
	type DesafioMfa,
	enviarCodigoMfa,
	iniciarEnrollMfa,
	type ResultadoConfirmarMfa,
	type ResultadoEnviarCodigoMfa,
	type ResultadoIniciarEnrollMfa,
} from './mfa'
export {
	type ResultadoRedefinirSenha,
	type ResultadoSolicitarRecuperacao,
	redefinirSenha,
	solicitarRecuperacaoDeSenha,
} from './recuperacao-senha'
export { sair } from './sair'

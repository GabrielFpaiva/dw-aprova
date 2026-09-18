import { obterClienteAuth } from './cliente'
import { type AuthErrors, traduzirErroAuth } from './erros'

export type ResultadoEntrar = { sucesso: true; precisaMfa: boolean } | { sucesso: false; erro: AuthErrors }

/**
 * Tela 01 — sign-in por e-mail/senha, client-side contra o Supabase Auth.
 *
 * `precisaMfa` reflete o Authenticator Assurance Level da sessão recém-criada: usuário com
 * fator TOTP verificado entra em `aal1` (só a senha) e precisa completar o desafio de `aal2`
 * (tela 02) antes de qualquer chamada que exija sessão plena. Quem não tem fator nenhum
 * (ainda não passou pela tela 04b) já sai em `aal2` e `precisaMfa` vem `false`.
 */
export async function entrar({ email, senha }: { email: string; senha: string }): Promise<ResultadoEntrar> {
	const supabase = obterClienteAuth()
	const { error } = await supabase.auth.signInWithPassword({ email, password: senha })

	if (error) return { sucesso: false, erro: traduzirErroAuth(error) }

	const { data, error: erroAal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
	if (erroAal || !data) return { sucesso: false, erro: traduzirErroAuth(erroAal) }

	const precisaMfa = data.currentLevel === 'aal1' && data.nextLevel === 'aal2'
	return { sucesso: true, precisaMfa }
}

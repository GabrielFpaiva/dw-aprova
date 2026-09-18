import { URL_SITE } from '../site'
import { obterClienteAuth } from './cliente'
import { type AuthErrors, traduzirErroAuth } from './erros'

/**
 * Rota da tela 03 (task 8, ainda não construída) para onde o link do e-mail de recuperação
 * volta. O Supabase cria a sessão de recuperação a partir da URL — a própria tela decide
 * "pedir link" vs. "definir nova senha" pela presença dessa sessão (`auth.getSession()`).
 * Ajustar aqui se a task 8 escolher outro caminho.
 */
const ROTA_REDEFINIR_SENHA = '/dwhub/recuperar-senha'

export type ResultadoSolicitarRecuperacao = { sucesso: true } | { sucesso: false; erro: AuthErrors }

/**
 * Tela 03, primeira etapa — dispara o e-mail com o link de recuperação. A expiração de 30
 * minutos é configurada no dashboard do Supabase (Auth → Email → link de recuperação), não
 * neste código.
 */
export async function solicitarRecuperacaoDeSenha(email: string): Promise<ResultadoSolicitarRecuperacao> {
	const supabase = obterClienteAuth()
	const { error } = await supabase.auth.resetPasswordForEmail(email, {
		redirectTo: `${URL_SITE}${ROTA_REDEFINIR_SENHA}`,
	})

	if (error) return { sucesso: false, erro: traduzirErroAuth(error) }
	return { sucesso: true }
}

export type ResultadoRedefinirSenha = { sucesso: true } | { sucesso: false; erro: AuthErrors }

/**
 * Tela 03, segunda etapa — troca a senha a partir da sessão que o Supabase cria
 * automaticamente ao abrir o link do e-mail. Sem sessão de recuperação válida (link vencido,
 * já usado, ou a tela aberta direto sem passar pelo e-mail) o erro vira
 * `LINK_RECUPERACAO_EXPIRADO`, não o `SESSAO_AUSENTE` genérico — porque nesse fluxo é
 * exatamente isso que aconteceu.
 */
export async function redefinirSenha(novaSenha: string): Promise<ResultadoRedefinirSenha> {
	const supabase = obterClienteAuth()
	const { data: sessaoAtual } = await supabase.auth.getSession()

	if (!sessaoAtual.session) return { sucesso: false, erro: 'LINK_RECUPERACAO_EXPIRADO' }

	const { error } = await supabase.auth.updateUser({ password: novaSenha })
	if (!error) return { sucesso: true }

	const erroTraduzido = traduzirErroAuth(error)
	return {
		sucesso: false,
		erro: erroTraduzido === 'SESSAO_AUSENTE' ? 'LINK_RECUPERACAO_EXPIRADO' : erroTraduzido,
	}
}

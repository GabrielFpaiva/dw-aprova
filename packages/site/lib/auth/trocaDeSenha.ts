import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { obterClienteAuth } from './cliente'
import { type AuthErrors, traduzirErroAuth } from './erros'
import { erroDoTamanhoDaSenha } from './senha'

export type ResultadoTrocarSenha = { sucesso: true } | { sucesso: false; erro: AuthErrors }

/**
 * Um cliente só para conferir a senha atual, sem guardar sessão: o `signInWithPassword` no cliente do Hub trocaria a
 * sessão aberta (e, com o 2FA ligado um dia, a rebaixaria para aal1).
 */
function clienteDaConferencia(): SupabaseClient {
	return createClient(
		process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
		process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
		{
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
				storageKey: 'dwhub-conferencia-da-senha',
			},
		},
	)
}

/**
 * A troca de senha do Meu perfil (task 124), no cliente, contra o Supabase Auth, como a recuperação: a API não troca
 * senha. Confere a senha atual antes, porque a sessão aberta sozinha não prova quem está no teclado (o mesmo cuidado
 * da `recuperar-senha`). A sessão da conferência sai em `scope: 'local'`: o `global` derrubaria a do Hub junto.
 */
export async function trocarSenha(
	atual: string,
	nova: string,
	conferencia: SupabaseClient = clienteDaConferencia(),
): Promise<ResultadoTrocarSenha> {
	const auth = obterClienteAuth().auth
	const email = (await auth.getSession()).data.session?.user.email
	if (!email) return { sucesso: false, erro: 'SESSAO_AUSENTE' }

	const { error: recusa } = await conferencia.auth.signInWithPassword({ email, password: atual })
	if (recusa) return { sucesso: false, erro: traduzirErroAuth(recusa) }
	await conferencia.auth.signOut({ scope: 'local' }).catch(() => {})

	const { error } = await auth.updateUser({ password: nova })
	if (!error) return { sucesso: true }
	// o "Secure password change" do projeto pede login recente: sair e entrar de novo resolve
	if ((error as { code?: string }).code === 'reauthentication_needed')
		return { sucesso: false, erro: 'SESSAO_AUSENTE' }
	return { sucesso: false, erro: traduzirErroAuth(error) }
}

/** O erro do formulário antes de ir ao Supabase, ou `null`. A nova segue a régua do convite (`erroDoTamanhoDaSenha`). */
export function erroDaTrocaDeSenha(atual: string, nova: string, confirmacao: string): string | null {
	if (!atual) return 'Digite a sua senha atual.'
	return erroDoTamanhoDaSenha(nova) ?? (nova === confirmacao ? null : 'As senhas não conferem.')
}

import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { obterClienteAuth } from './cliente'
import { erroDaTrocaDeSenha, trocarSenha } from './trocaDeSenha'

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://supabase.test'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'anon'

const SESSAO = { data: { session: { user: { email: 'ana@dwimoveisjp.com.br' } } }, error: null }

/** O cliente da conferência, à parte: só o `signInWithPassword` e o `signOut` dele importam. */
function conferencia(recusa: { code?: string; message: string } | null = null) {
	const signInWithPassword = mock(async () => ({ data: {}, error: recusa }))
	const signOut = mock(async () => ({ error: null }))
	return {
		cliente: { auth: { signInWithPassword, signOut } } as unknown as SupabaseClient,
		signInWithPassword,
		signOut,
	}
}

const espioes: { mockRestore: () => void }[] = []
afterEach(() => {
	for (const e of espioes.splice(0)) e.mockRestore()
})

function sessaoDoHub(updateUser: { code?: string; message: string } | null = null) {
	const auth = obterClienteAuth().auth
	espioes.push(spyOn(auth, 'getSession').mockResolvedValue(SESSAO as never))
	const troca = spyOn(auth, 'updateUser').mockResolvedValue({ data: {}, error: updateUser } as never)
	espioes.push(troca)
	return troca
}

/**
 * Task 124: a troca de senha do Meu perfil confere a senha atual antes. Sem isso, quem achasse o Hub aberto num
 * computador trocaria a senha da pessoa (o furo que a recuperação de senha já evita, ver `recuperar-senha/page.tsx`).
 */
describe('auth · trocar a senha no Meu perfil', () => {
	it('confere a atual num cliente à parte e troca no do Hub', async () => {
		const troca = sessaoDoHub()
		const c = conferencia()

		expect(await trocarSenha('atual-da-ana', 'nova-senha-da-ana', c.cliente)).toEqual({ sucesso: true })
		expect(c.signInWithPassword).toHaveBeenCalledWith({
			email: 'ana@dwimoveisjp.com.br',
			password: 'atual-da-ana',
		})
		// a sessão da conferência sai sozinha: `global` derrubaria a sessão do Hub junto
		expect(c.signOut).toHaveBeenCalledWith({ scope: 'local' })
		expect(troca).toHaveBeenCalledWith({ password: 'nova-senha-da-ana' })
	})

	it('a atual errada não troca nada', async () => {
		const troca = sessaoDoHub()
		const c = conferencia({ code: 'invalid_credentials', message: 'Invalid login credentials' })

		expect(await trocarSenha('errada', 'nova-senha-da-ana', c.cliente)).toEqual({
			sucesso: false,
			erro: 'CREDENCIAIS_INVALIDAS',
		})
		expect(troca).not.toHaveBeenCalled()
	})

	it('sem sessão no Hub, não confere nem troca', async () => {
		espioes.push(
			spyOn(obterClienteAuth().auth, 'getSession').mockResolvedValue({
				data: { session: null },
				error: null,
			} as never),
		)
		const c = conferencia()

		expect(await trocarSenha('atual', 'nova-senha-da-ana', c.cliente)).toEqual({
			sucesso: false,
			erro: 'SESSAO_AUSENTE',
		})
		expect(c.signInWithPassword).not.toHaveBeenCalled()
	})

	/** O "Secure password change" do Supabase pede um login recente: a pessoa sai e entra de novo. */
	it('o Supabase pedindo login recente vira sessão ausente', async () => {
		sessaoDoHub({ code: 'reauthentication_needed', message: 'Password update requires reauthentication' })

		expect(await trocarSenha('atual', 'nova-senha-da-ana', conferencia().cliente)).toEqual({
			sucesso: false,
			erro: 'SESSAO_AUSENTE',
		})
	})

	it('a nova igual à atual vem do Supabase com o código dela', async () => {
		sessaoDoHub({ code: 'same_password', message: 'same' })

		expect(await trocarSenha('atual', 'atual', conferencia().cliente)).toEqual({
			sucesso: false,
			erro: 'SENHA_IGUAL_A_ATUAL',
		})
	})
})

describe('auth · o formulário da troca de senha', () => {
	it('sem a atual, pede a atual', () => {
		expect(erroDaTrocaDeSenha('', 'a'.repeat(12), 'a'.repeat(12))).toBe('Digite a sua senha atual.')
	})

	it('a nova curta usa a régua do convite', () => {
		expect(erroDaTrocaDeSenha('atual', 'curta', 'curta')).toBe(
			'A senha precisa ter pelo menos 12 caracteres.',
		)
	})

	it('a confirmação diferente não passa', () => {
		expect(erroDaTrocaDeSenha('atual', 'a'.repeat(12), 'b'.repeat(12))).toBe('As senhas não conferem.')
	})

	it('tudo certo, nenhum erro', () => {
		expect(erroDaTrocaDeSenha('atual', 'a'.repeat(12), 'a'.repeat(12))).toBeNull()
	})
})

import { ErroDaApi, ErroDeRede } from './erros'
import type { ParDeTokens, Sessao } from './sessao'

/** O `fetch` que o cliente usa: o do navegador, ou um de mentira nos testes. */
export type Busca = (url: string, init?: RequestInit) => Promise<Response>

type Opcoes = { base: string; sessao: Sessao; fetch?: Busca }

async function ler<T>(r: Response): Promise<T> {
	const corpo = (await r.json().catch(() => null)) as Record<string, unknown> | null
	if (r.ok) return corpo as T
	const { error, ...extras } = corpo ?? {}
	throw new ErroDaApi(r.status, typeof error === 'string' ? error : 'ERRO_INESPERADO', extras)
}

export function criarCliente({ base, sessao, fetch: f = fetch }: Opcoes) {
	async function enviar(caminho: string, init: RequestInit, token: string | null): Promise<Response> {
		const headers = new Headers(init.headers)
		if (init.body !== undefined) headers.set('content-type', 'application/json')
		if (token) headers.set('authorization', `Bearer ${token}`)
		try {
			return await f(`${base}${caminho}`, { ...init, headers })
		} catch {
			throw new ErroDeRede()
		}
	}

	/**
	 * Sem sessão. Só apaga o cofre quando a API recusou o token renovado; sem refresh lido não apaga: no iPhone, o
	 * Keychain trancado (aparelho bloqueado) também devolve "nada", e apagar ali jogava fora uma sessão boa (24/11). A
	 * renovação recusada (`SESSAO_INVALIDA`) a `Sessao` já apagou.
	 */
	async function semSessao(apagar: boolean): Promise<never> {
		if (apagar) await sessao.sair()
		throw new ErroDaApi(401, 'SESSAO_INVALIDA')
	}

	return {
		/**
		 * `autenticado` (padrão) manda o token curto; no 401, renova uma vez e repete. Se o token em uso já foi
		 * trocado por outra chamada, repete com o atual sem renovar de novo (cada renovação gira o refresh).
		 */
		async pedir<T = unknown>(
			caminho: string,
			init: RequestInit = {},
			opcoes: { autenticado?: boolean } = {},
		): Promise<T> {
			if (opcoes.autenticado === false) return ler<T>(await enviar(caminho, init, null))

			const usado = sessao.tokenAtual() ?? (await sessao.renovarUmaVez())
			if (!usado) return semSessao(false)
			const primeira = await enviar(caminho, init, usado)
			if (primeira.status !== 401) return ler<T>(primeira)

			const atual = sessao.tokenAtual()
			const outro = atual && atual !== usado ? atual : await sessao.renovarUmaVez()
			if (!outro) return semSessao(false)
			const segunda = await enviar(caminho, init, outro)
			if (segunda.status === 401) return semSessao(true)
			return ler<T>(segunda)
		},
	}
}

export type Cliente = ReturnType<typeof criarCliente>

/** A renovação vai por fora do `pedir`: ela não manda token curto, e o 401 dela é o fim da sessão. */
export function renovarPelaApi(base: string, f: Busca = fetch) {
	return async (refreshToken: string): Promise<ParDeTokens> => {
		let r: Response
		try {
			r = await f(`${base}/clientes/sessao/renovar`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ refreshToken }),
			})
		} catch {
			throw new ErroDeRede()
		}
		return ler<ParDeTokens>(r)
	}
}

import { decodeJwt, jwtVerify, SignJWT } from 'jose'

/**
 * Um Supabase de mentira, só com o que o percurso da reunião usa: o login por senha do Auth e o
 * Storage de documentos. Existe porque a máquina dos agentes não sobe o Supabase (nem Auth nem
 * Storage), e o percurso tem de rodar contra a API de verdade — o `SUPABASE_URL` da API e o
 * `NEXT_PUBLIC_SUPABASE_URL` do site apontam para cá, e nenhum dos dois sabe que é falso.
 *
 * - **Auth:** `POST /auth/v1/token?grant_type=password` procura a pessoa na tabela `usuario` pelo
 *   e-mail (ativa ou não: o Auth real não olha o `ativo`, quem barra é a API, com 403) e confere a senha única do percurso. O `access_token` é um JWT HS256 assinado
 *   com o `AUTH_JWT_SECRET`, o mesmo que a API confere em `verifyToken`, com `sub`, `email` e
 *   `app_metadata.papel`. `refresh_token`, `user` e `logout` respondem o bastante para o
 *   `@supabase/supabase-js` do navegador seguir a vida.
 * - **Storage:** URL assinada de envio e de leitura, o `PUT` do navegador, `info`, download com a
 *   service role e remoção — as rotas de `SupabaseDocumentoStorage` e `SupabaseCopiaStorage`, com os
 *   mesmos formatos de resposta (inclusive o 400 com `NoSuchKey` para objeto inexistente). Os
 *   arquivos ficam na memória e somem quando o processo sai.
 *
 * Nada aqui confere a service role: o servidor só escuta em `localhost`.
 */

interface Arquivo {
	readonly bytes: Uint8Array
	readonly contentType: string
	readonly criadoEm: Date
}

export interface OpcoesDoSupabaseLocal {
	readonly porta: number
	readonly segredoJwt: string
	readonly senha: string
	/** Quem pode entrar: o e-mail vira `{ id, papel }`, ou `null` quando não há conta com ele (ativa ou não). */
	readonly buscarConta: (email: string) => Promise<{ id: string; papel: string } | null>
	/**
	 * Auditoria, lapada 2 (18/10): a Admin API que o aceite do convite chama (`SupabaseContasDeAcesso`). Devolve o id
	 * da conta nova, ou `null` quando o e-mail já existe. Sem ela, a rota responde 404, como antes. A senha que vem
	 * junto fica guardada para aquela conta, e o login dela confere essa, não a senha única do percurso (review da
	 * task 102: o teste do convite passava sem provar a senha criada).
	 */
	readonly criarConta?: (email: string) => Promise<string | null>
}

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
	'access-control-allow-headers': '*',
	'access-control-max-age': '600',
}

function json(corpo: unknown, status = 200): Response {
	return new Response(JSON.stringify(corpo), {
		status,
		headers: { ...CORS, 'content-type': 'application/json' },
	})
}

function naoExiste(): Response {
	return json({ statusCode: '404', code: 'NoSuchKey', error: 'not_found', message: 'Object not found' }, 400)
}

/** `bucket/caminho/com/barras` a partir dos segmentos da URL, decodificados um a um. */
function chaveDe(segmentos: string[]): string {
	return segmentos.map(decodeURIComponent).join('/')
}

export function subirSupabaseLocal(opcoes: OpcoesDoSupabaseLocal) {
	const arquivos = new Map<string, Arquivo>()
	const segredo = new TextEncoder().encode(opcoes.segredoJwt)

	async function tokenDeArquivo(chave: string, segundos: number): Promise<string> {
		return new SignJWT({ url: chave })
			.setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
			.setIssuedAt()
			.setExpirationTime(Math.floor(Date.now() / 1000) + segundos)
			.sign(segredo)
	}

	async function tokenValePara(token: string | null, chave: string): Promise<boolean> {
		if (!token) return false
		try {
			const { payload } = await jwtVerify(token, segredo)
			return payload.url === chave
		} catch {
			return false
		}
	}

	async function sessao(email: string, conta: { id: string; papel: string }) {
		const agora = Math.floor(Date.now() / 1000)
		const expiraEm = agora + 3600
		const usuario = {
			id: conta.id,
			aud: 'authenticated',
			role: 'authenticated',
			email,
			app_metadata: { provider: 'email', providers: ['email'], papel: conta.papel },
			user_metadata: {},
			factors: [],
			created_at: new Date(0).toISOString(),
		}
		const accessToken = await new SignJWT({
			email,
			role: 'authenticated',
			aal: 'aal1',
			amr: [{ method: 'password', timestamp: agora }],
			session_id: crypto.randomUUID(),
			app_metadata: usuario.app_metadata,
			user_metadata: {},
		})
			.setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
			.setSubject(conta.id)
			.setAudience('authenticated')
			.setIssuedAt(agora)
			.setExpirationTime(expiraEm)
			.sign(new TextEncoder().encode(opcoes.segredoJwt))
		return {
			access_token: accessToken,
			token_type: 'bearer',
			expires_in: 3600,
			expires_at: expiraEm,
			refresh_token: Buffer.from(email).toString('base64url'),
			user: usuario,
		}
	}

	/** As senhas das contas criadas pela Admin API (o aceite do convite), por e-mail em minúsculas. */
	const senhasCriadas = new Map<string, string>()
	const senhaDe = (email: string | undefined) =>
		(email && senhasCriadas.get(email.toLowerCase())) ?? opcoes.senha

	async function auth(req: Request, url: URL, rota: string[]): Promise<Response> {
		if (rota[0] === 'token' && req.method === 'POST') {
			const corpo = (await req.json().catch(() => ({}))) as Record<string, string | undefined>
			const tipo = url.searchParams.get('grant_type')
			const email =
				tipo === 'password'
					? corpo.email
					: tipo === 'refresh_token' && corpo.refresh_token
						? Buffer.from(corpo.refresh_token, 'base64url').toString()
						: undefined
			if (tipo === 'password' && corpo.password !== senhaDe(email)) {
				return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
			}
			const conta = email ? await opcoes.buscarConta(email) : null
			if (!email || !conta) {
				return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
			}
			return json(await sessao(email, conta))
		}
		if (rota[0] === 'user' && req.method === 'GET') {
			const token = req.headers.get('authorization')?.replace(/^Bearer /i, '')
			if (!token) return json({ code: 401, error_code: 'no_authorization', msg: 'sem token' }, 401)
			const { sub, email, app_metadata } = decodeJwt(token)
			return json({ id: sub, aud: 'authenticated', role: 'authenticated', email, app_metadata, factors: [] })
		}
		if (rota[0] === 'logout') return new Response(null, { status: 204, headers: CORS })
		if (rota[0] === 'factors' && req.method === 'GET') return json([])
		if (rota[0] === 'admin' && rota[1] === 'users' && req.method === 'POST' && opcoes.criarConta) {
			const corpo = (await req.json().catch(() => ({}))) as { email?: string; password?: string }
			if (!corpo.email) return json({ code: 400, error_code: 'validation_failed', msg: 'sem e-mail' }, 400)
			if (!corpo.password) return json({ code: 400, error_code: 'validation_failed', msg: 'sem senha' }, 400)
			const id = await opcoes.criarConta(corpo.email)
			if (!id) return json({ code: 422, error_code: 'email_exists', msg: 'already been registered' }, 422)
			senhasCriadas.set(corpo.email.toLowerCase(), corpo.password)
			return json({ id, email: corpo.email, aud: 'authenticated', role: 'authenticated' })
		}
		return json(
			{ code: 404, error_code: 'not_found', msg: `rota de auth não simulada: ${rota.join('/')}` },
			404,
		)
	}

	async function storage(req: Request, url: URL, rota: string[]): Promise<Response> {
		// rota começa em `object`
		const [, primeiro, segundo, ...resto] = rota
		const token = url.searchParams.get('token')

		if (primeiro === 'upload' && segundo === 'sign') {
			const chave = chaveDe(resto)
			if (req.method === 'POST') {
				const assinado = await tokenDeArquivo(chave, 2 * 60 * 60)
				return json({ url: `/object/upload/sign/${resto.join('/')}?token=${assinado}`, token: assinado })
			}
			if (req.method === 'PUT') {
				if (!(await tokenValePara(token, chave))) return json({ statusCode: '403', message: 'token' }, 400)
				const bytes = new Uint8Array(await req.arrayBuffer())
				const contentType = req.headers.get('content-type') ?? 'application/octet-stream'
				arquivos.set(chave, { bytes, contentType, criadoEm: new Date() })
				return json({ Key: chave })
			}
		}

		if (primeiro === 'sign' && segundo) {
			const segmentos = [segundo, ...resto]
			const chave = chaveDe(segmentos)
			if (req.method === 'POST') {
				if (!arquivos.has(chave)) return naoExiste()
				const { expiresIn } = (await req.json().catch(() => ({}))) as { expiresIn?: number }
				const assinado = await tokenDeArquivo(chave, expiresIn ?? 60)
				return json({ signedURL: `/object/sign/${segmentos.join('/')}?token=${assinado}` })
			}
			if (req.method === 'GET') {
				if (!(await tokenValePara(token, chave))) return json({ statusCode: '400', message: 'token' }, 400)
				const arquivo = arquivos.get(chave)
				if (!arquivo) return naoExiste()
				return new Response(arquivo.bytes, { headers: { ...CORS, 'content-type': arquivo.contentType } })
			}
		}

		if (primeiro === 'info' && segundo === 'authenticated') {
			const arquivo = arquivos.get(chaveDe(resto))
			if (!arquivo) return naoExiste()
			return json({ size: arquivo.bytes.byteLength, content_type: arquivo.contentType })
		}

		if (primeiro === 'list' && segundo && req.method === 'POST') return json([])

		if (primeiro) {
			const segmentos = [primeiro, ...(segundo ? [segundo] : []), ...resto]
			const chave = chaveDe(segmentos)
			if (req.method === 'GET') {
				const arquivo = arquivos.get(chave)
				if (!arquivo) return naoExiste()
				return new Response(arquivo.bytes, { headers: { ...CORS, 'content-type': arquivo.contentType } })
			}
			if (req.method === 'POST') {
				const bytes = new Uint8Array(await req.arrayBuffer())
				const contentType = req.headers.get('content-type') ?? 'application/octet-stream'
				arquivos.set(chave, { bytes, contentType, criadoEm: new Date() })
				return json({ Key: chave })
			}
			if (req.method === 'DELETE') {
				if (segmentos.length === 1) {
					const { prefixes = [] } = (await req.json().catch(() => ({}))) as { prefixes?: string[] }
					for (const p of prefixes) arquivos.delete(`${chave}/${p}`)
					return json([])
				}
				if (!arquivos.delete(chave)) return naoExiste()
				return json([{ name: chave }])
			}
		}

		return json({ statusCode: '404', message: `rota de storage não simulada: ${rota.join('/')}` }, 404)
	}

	return Bun.serve({
		port: opcoes.porta,
		hostname: 'localhost',
		async fetch(req) {
			if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
			const url = new URL(req.url)
			const partes = url.pathname.split('/').filter(Boolean)
			if (partes[0] === 'auth' && partes[1] === 'v1') return auth(req, url, partes.slice(2))
			if (partes[0] === 'storage' && partes[1] === 'v1' && partes[2] === 'object') {
				return storage(req, url, partes.slice(2))
			}
			return json({ message: `não simulado: ${url.pathname}` }, 404)
		},
	})
}

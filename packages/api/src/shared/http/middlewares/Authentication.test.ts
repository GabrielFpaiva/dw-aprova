import { describe, expect, it } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import type { BuscarPerfilDeAcesso, PerfilDeAcesso } from '@shared/auth/PerfilDeAcesso'
import { BaseError } from '@shared/types/BaseError'
import { Hono } from 'hono'
import type { HonoEnv } from '../HonoEnv'
import { criarAutenticacao } from './Authentication'

const ID = 'b1f0a5c2-9d3e-4a71-8c62-0f5e7d418a99'

const doToken: AuthenticatedUser = { id: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR }

interface Cenario {
	verificar?: (token: string) => Promise<AuthenticatedUser>
	perfil?: PerfilDeAcesso | null
	buscarPerfil?: BuscarPerfilDeAcesso
}

function app(cenario: Cenario = {}) {
	const hono = new Hono<HonoEnv>()

	// `'perfil' in cenario` e não `??`: o cenário do perfil ausente passa `null` de propósito.
	const perfil = 'perfil' in cenario ? cenario.perfil : { papel: Papel.CORRETOR, ativo: true }

	hono.use(
		'*',
		criarAutenticacao({
			verificar: cenario.verificar ?? (async () => doToken),
			buscarPerfil: cenario.buscarPerfil ?? (async () => perfil ?? null),
		}),
	)

	hono.get('/quem', c => c.json({ usuario: c.get('usuario') ?? null }))

	return hono
}

async function chamar(hono: Hono<HonoEnv>, header?: string) {
	const res = await hono.request('/quem', header ? { headers: { authorization: header } } : undefined)
	return {
		status: res.status,
		usuario: ((await res.json()) as { usuario: AuthenticatedUser | null }).usuario,
	}
}

function naoAutenticado() {
	return new BaseError('NAO_AUTENTICADO')
}

describe('middleware de autenticação', () => {
	it('segue anônimo sem header', async () => {
		const { usuario } = await chamar(app())

		expect(usuario).toBeNull()
	})

	it('segue anônimo quando o esquema não é Bearer', async () => {
		const { usuario } = await chamar(app(), 'Basic YWxhZGRpbjpvcGVuc2VzYW1v')

		expect(usuario).toBeNull()
	})

	it('aceita Bearer em qualquer caixa, porque cliente HTTP varia', async () => {
		const { usuario } = await chamar(app(), 'bearer token-bom')

		expect(usuario?.id).toBe(ID)
	})

	it('põe no contexto quem o token identifica', async () => {
		const { usuario } = await chamar(app(), 'Bearer token-bom')

		expect(usuario).toEqual({ id: ID, email: 'ana@dwaprova.com.br', papel: Papel.CORRETOR })
	})

	/**
	 * O token é assinado e só muda quando expira. Se alguém for promovido ou rebaixado, o
	 * papel do banco é o que vale — senão a mudança só teria efeito na próxima sessão.
	 */
	it('usa o papel do banco, não o que veio no token', async () => {
		const { usuario } = await chamar(
			app({ perfil: { papel: Papel.ADMIN_GERAL, ativo: true } }),
			'Bearer token-bom',
		)

		expect(usuario?.papel).toBe(Papel.ADMIN_GERAL)
	})

	it('segue anônimo quando o acesso foi desativado', async () => {
		const { usuario } = await chamar(
			app({ perfil: { papel: Papel.CORRETOR, ativo: false } }),
			'Bearer token-bom',
		)

		expect(usuario).toBeNull()
	})

	it('segue anônimo quando o token é válido mas não há perfil na tabela', async () => {
		const { usuario } = await chamar(app({ perfil: null }), 'Bearer token-bom')

		expect(usuario).toBeNull()
	})

	/**
	 * Quem recusa é o Handler, que é o único que sabe se o usecase é público. O middleware
	 * cair para anônimo faz a rota pública continuar servindo mesmo com token vencido.
	 */
	it('segue anônimo quando o token não passa na verificação', async () => {
		const hono = app({
			verificar: async () => {
				throw naoAutenticado()
			},
		})

		const { status, usuario } = await chamar(hono, 'Bearer token-ruim')

		expect(status).toBe(200)
		expect(usuario).toBeNull()
	})

	/**
	 * Banco fora do ar não é token ruim. Virar anônimo transformaria indisponibilidade em
	 * 401, que manda o usuário tentar a senha de novo e não acende alarme nenhum.
	 */
	it('deixa falha de infraestrutura subir em vez de virar anônimo', async () => {
		const hono = app({
			buscarPerfil: async () => {
				throw new Error('conexão caiu')
			},
		})
		hono.onError((_erro, c) => c.json({ error: 'ERRO_INESPERADO' }, 500))

		const res = await hono.request('/quem', { headers: { authorization: 'Bearer token-bom' } })

		expect(res.status).toBe(500)
	})
})

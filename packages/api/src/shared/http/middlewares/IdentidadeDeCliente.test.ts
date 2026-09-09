import { describe, expect, it } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import { Hono } from 'hono'
import type { HonoEnv } from '../HonoEnv'
import { criarAutenticacao } from './Authentication'
import { criarIdentidadeDeCliente } from './IdentidadeDeCliente'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const FUNCIONARIO_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const doTokenDoHub: AuthenticatedUser = {
	id: FUNCIONARIO_ID,
	email: 'ana@dwaprova.com.br',
	papel: Papel.CORRETOR,
}

interface Cenario {
	/** Quando presente, a autenticação do Hub reconhece o Bearer como sessão. */
	sessaoDoHub?: boolean
	verificarCliente?: (token: string) => Promise<string>
}

function app(cenario: Cenario = {}) {
	const hono = new Hono<HonoEnv>()

	if (cenario.sessaoDoHub) {
		hono.use(
			'*',
			criarAutenticacao({
				verificar: async () => doTokenDoHub,
				buscarPerfil: async () => ({ papel: Papel.CORRETOR, ativo: true }),
			}),
		)
	}

	hono.use(
		'*',
		criarIdentidadeDeCliente({
			verificar: cenario.verificarCliente ?? (async () => CLIENTE_ID),
		}),
	)

	hono.get('/quem', c => c.json({ clienteId: c.get('clienteId') ?? null }))

	return hono
}

async function chamar(hono: Hono<HonoEnv>, header?: string) {
	const res = await hono.request('/quem', header ? { headers: { authorization: header } } : undefined)
	return {
		status: res.status,
		clienteId: ((await res.json()) as { clienteId: string | null }).clienteId,
	}
}

function naoAutenticado() {
	return new BaseError('NAO_AUTENTICADO')
}

describe('middleware de identidade do cliente', () => {
	it('segue anônimo sem header', async () => {
		const { clienteId } = await chamar(app())

		expect(clienteId).toBeNull()
	})

	it('segue anônimo quando o esquema não é Bearer', async () => {
		const { clienteId } = await chamar(app(), 'Basic YWxhZGRpbjpvcGVuc2VzYW1v')

		expect(clienteId).toBeNull()
	})

	it('põe no contexto de quem é o token', async () => {
		const { clienteId } = await chamar(app(), 'Bearer token-bom')

		expect(clienteId).toBe(CLIENTE_ID)
	})

	it('aceita Bearer em qualquer caixa, porque cliente HTTP varia', async () => {
		const { clienteId } = await chamar(app(), 'bearer token-bom')

		expect(clienteId).toBe(CLIENTE_ID)
	})

	it('segue anônimo com token ruim, e quem recusa é o usecase', async () => {
		const { status, clienteId } = await chamar(
			app({
				verificarCliente: async () => {
					throw naoAutenticado()
				},
			}),
			'Bearer token-ruim',
		)

		expect(status).toBe(200)
		expect(clienteId).toBeNull()
	})

	/**
	 * Falha que não é de autenticação — segredo ausente, por exemplo — vira 500. Cair para
	 * anônimo transformaria configuração faltando em "seu token venceu".
	 */
	it('deixa subir o que não é falha de autenticação', async () => {
		const hono = app({
			verificarCliente: async () => {
				throw new Error('CLIENTE_TOKEN_SECRET ausente')
			},
		})
		hono.onError((_erro, c) => c.json({ erro: 'ERRO_INESPERADO' }, 500))

		const res = await hono.request('/quem', { headers: { authorization: 'Bearer qualquer' } })

		expect(res.status).toBe(500)
	})

	/**
	 * O funcionário e o cliente chegam no mesmo header. Se a sessão do Hub já foi reconhecida,
	 * o token não é de cliente — e tratar como se fosse daria ao funcionário a jornada de
	 * alguém sem passar por escopo nenhum.
	 */
	it('não identifica cliente quando o Bearer já era sessão do Hub', async () => {
		const { clienteId } = await chamar(app({ sessaoDoHub: true }), 'Bearer sessao-do-hub')

		expect(clienteId).toBeNull()
	})
})

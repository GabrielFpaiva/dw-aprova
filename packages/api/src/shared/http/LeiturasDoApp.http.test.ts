import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { rotasExternas as clienteExterno } from '@cliente/handlers'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { SessaoDoApp } from '@identificacao/entities'
import { rotasExternas as identificacaoExterno } from '@identificacao/handlers'
import { INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { rotasExternas as interesseExterno } from '@interesse/handlers'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { rotasExternas as negociacaoExterno } from '@negociacao/handlers'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { type AuthenticatedUser, emitirTokenDeCliente, Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { identidadeDeCliente } from '@shared/http/middlewares/IdentidadeDeCliente'
import { createRouter } from '@shared/http/Router'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	DADOS_DE_CORRETOR,
	eventosDe,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'

/**
 * As leituras e o "Sair" da task 31 pelas rotas reais, com o middleware de identidade de verdade (o que confere a
 * sessão no banco a cada requisição), e não com o `ctx` montado à mão. O `app` é só o `Router`, sem a autenticação do
 * Hub, que pede o Supabase; a sessão do Hub entra pelo `usuario` posto antes, como a autenticação faria.
 */
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const CORRETOR_DO_HUB: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dw.com',
	papel: Papel.CORRETOR,
}

describe('leituras do app e o "Sair" (task 31)', () => {
	let testBed: TestBed
	let app: Hono<HonoEnv>
	let sessaoDoHub: AuthenticatedUser | undefined

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				CLIENTE_REGISTRY,
				IDENTIFICACAO_REGISTRY,
				ESTOQUE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
			],
			tables: TABELAS,
			// o `Router` resolve o usecase no container raiz, como nos outros testes de rota
			testContainer: container,
		})
		app = new Hono<HonoEnv>()
		app.use('*', async (c, next) => {
			if (sessaoDoHub) c.set('usuario', sessaoDoHub)
			await next()
		})
		app.use('*', identidadeDeCliente)
		const rota = createRouter(app)
		for (const registrar of [clienteExterno, identificacaoExterno, interesseExterno, negociacaoExterno])
			registrar(rota)
	})

	beforeEach(async () => {
		await testBed.reset()
		sessaoDoHub = undefined
		await semearCorretores()
		await semearCliente()
	})

	afterAll(async () => {
		await testBed.reset()
		await testBed.destroy()
	})

	async function entrar(clienteId = CLIENTE_ID) {
		const { sessao, refreshToken } = SessaoDoApp.abrir(clienteId, new Date())
		await testBed.resolve<SessaoRepository>(SessaoRepository).save(sessao)
		const { token } = await emitirTokenDeCliente(clienteId, sessao.id.value)
		return { token, refreshToken }
	}

	// Um IP por pedido, salvo quando o teste é o limite por IP: o contador das rotas do app vive no módulo.
	let ip = 0
	const proximoIp = () => `10.2.0.${++ip % 250}`

	const ler = async (caminho: string, token?: string) => {
		const resposta = await app.request(caminho, {
			headers: token ? { authorization: `Bearer ${token}` } : {},
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}

	const postar = async (
		caminho: string,
		corpo: Record<string, unknown>,
		{ token, deIp = proximoIp() }: { token?: string; deIp?: string } = {},
	) => {
		const resposta = await app.request(caminho, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-forwarded-for': deIp,
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
			body: JSON.stringify(corpo),
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}
	const sair = (refreshToken: string, opcoes?: { token?: string; deIp?: string }) =>
		postar('/clientes/sessao/encerrar', { refreshToken }, opcoes)

	it('GET /cliente: os dados do dono do token, com o CPF mascarado', async () => {
		const { token } = await entrar()
		const { status, body } = await ler('/cliente', token)
		expect(status).toBe(200)
		expect(body).toEqual({
			nome: null,
			cpfMascarado: '***.982.247-**',
			email: null,
			telefone: null,
			renda: null,
		})
	})

	it('sem token, ou com a sessão do Hub: 401, nas três leituras', async () => {
		for (const caminho of ['/cliente', '/interesse', '/negociacao'])
			expect(await ler(caminho)).toEqual({ status: 401, body: { error: 'NAO_AUTENTICADO' } })
		sessaoDoHub = CORRETOR_DO_HUB
		const { token } = await entrar()
		// o Bearer do cliente com uma sessão do Hub já reconhecida: o middleware não troca uma pela outra
		expect(await ler('/cliente', token)).toEqual({ status: 401, body: { error: 'NAO_AUTENTICADO' } })
	})

	it('GET /interesse sem interesse aberto: 404 INTERESSE_NAO_ENCONTRADO', async () => {
		const { token } = await entrar()
		expect(await ler('/interesse', token)).toEqual({
			status: 404,
			body: { error: 'INTERESSE_NAO_ENCONTRADO' },
		})
	})

	it('GET /negociacao: o primeiro nome e o WhatsApp do corretor, e a data', async () => {
		await db.update(usuario).set(DADOS_DE_CORRETOR).where(eq(usuario.id, CORRETOR_ID))
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
		const { token } = await entrar()
		const { status, body } = await ler('/negociacao', token)
		expect(status).toBe(200)
		expect(body.corretor).toEqual({ primeiroNome: 'Corretor', whatsapp: DADOS_DE_CORRETOR.whatsapp })
		expect(new Date(body.atualizadoEm as string).getTime()).not.toBeNaN()
	})

	it('o "Sair" derruba o token curto e o refresh daquela sessão; repetir é 401', async () => {
		const { token, refreshToken } = await entrar()
		expect((await ler('/cliente', token)).status).toBe(200)

		expect(await sair(refreshToken)).toEqual({ status: 200, body: { encerrada: true } })

		expect(await ler('/cliente', token)).toEqual({ status: 401, body: { error: 'NAO_AUTENTICADO' } })
		expect(await sair(refreshToken)).toEqual({ status: 401, body: { error: 'SESSAO_INVALIDA' } })
	})

	/** Review da #289: o "Sair" que recebe 429 deixa a sessão viva na API, com o app achando que saiu. */
	it('o "Sair" tem orçamento próprio: com o da renovação esgotado no mesmo IP, ainda revoga', async () => {
		const { refreshToken } = await entrar()
		const mesmoIp = '10.3.0.1'
		let ultima = 0
		for (let i = 0; i < 31; i++)
			ultima = (await postar('/clientes/sessao/renovar', { refreshToken: 'x'.repeat(43) }, { deIp: mesmoIp }))
				.status
		expect(ultima).toBe(429)

		expect(await sair(refreshToken, { deIp: mesmoIp })).toEqual({ status: 200, body: { encerrada: true } })
	})

	/**
	 * Review da #289: a rota é pública e o autor sai do contexto (`autorDe`). Com o Bearer de outro cliente, ou com a
	 * sessão do Hub, o evento da saída de Y não pode levar X, nem um funcionário, como autor: quem sai é o dono do refresh.
	 */
	it('o autor do evento do "Sair" é o dono do refresh, qualquer que seja o Bearer', async () => {
		const outro = await semearCliente(crypto.randomUUID(), '11144477735')
		const doOutro = await entrar(outro)
		const deste = await entrar()
		expect((await sair(deste.refreshToken, { token: doOutro.token })).status).toBe(200)

		sessaoDoHub = CORRETOR_DO_HUB
		const deNovo = await entrar()
		expect((await sair(deNovo.refreshToken)).status).toBe(200)

		const eventos = await eventosDe('encerrar_sessao')
		expect(eventos.map(e => [e.autorTipo, e.autorId, e.clienteId])).toEqual([
			['CLIENTE', CLIENTE_ID, CLIENTE_ID],
			['CLIENTE', CLIENTE_ID, CLIENTE_ID],
		])
	})
})

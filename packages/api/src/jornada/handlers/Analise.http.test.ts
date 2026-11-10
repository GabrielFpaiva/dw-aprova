import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { rotasExternas as jornadaExterno } from '@jornada/handlers'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { emitirTokenDeCliente } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, jornada, preAnalise } from '@shared/db/drizzle/schema'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { identidadeDeCliente } from '@shared/http/middlewares/IdentidadeDeCliente'
import { createRouter } from '@shared/http/Router'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	criarDocumento,
	eventosDe,
	semearCorretores,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'

/**
 * O "Mandar para a análise" pela rota de verdade (task 106.5, C-E3): o token do app, o `identidadeDeCliente` que
 * confere a sessão no banco, a porta do app e o `Router`. O envio é `publico` e não tem usuário: a escolha do
 * correspondente roda no contexto do cliente, sem `Handler.autorizar` (E-5), e nunca faz o envio falhar (E-3b).
 */
describe('POST /jornada/analise cria a pré-análise do correspondente (task 106.5)', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	const portaAntes = process.env.APP_DO_CLIENTE_ABERTO

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				IDENTIFICACAO_REGISTRY,
				DOCUMENTO_REGISTRY,
				JORNADA_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
			// o `Router` resolve o usecase no container raiz, como nos outros testes de rota
			testContainer: container,
		})
		app = new Hono<HonoEnv>()
		app.use('*', identidadeDeCliente)
		jornadaExterno(createRouter(app))
	})

	beforeEach(async () => {
		await bed.reset()
		process.env.APP_DO_CLIENTE_ABERTO = 'true'
	})

	afterEach(() => {
		if (portaAntes === undefined) delete process.env.APP_DO_CLIENTE_ABERTO
		else process.env.APP_DO_CLIENTE_ABERTO = portaAntes
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	/** O cliente do app com renda formal, os dois contracheques e o comprovante: pronto para mandar. */
	const prontoParaMandar = async () => {
		await db
			.insert(cliente)
			.values({ id: CLIENTE_ID, cpf: '52998224725', origem: 'APP', rendaTipo: 'FORMAL' })
		await db.insert(jornada).values({
			id: crypto.randomUUID(),
			clienteId: CLIENTE_ID,
			estado: 'DOCUMENTOS_PENDENTES',
			documentosEnviados: 2,
		})
		for (const tipo of ['CONTRACHEQUE', 'CONTRACHEQUE', 'COMPROVANTE_RESIDENCIA'] as const)
			await criarDocumento({ clienteId: CLIENTE_ID, tipo, situacao: 'AGUARDANDO_REVISAO' })
	}

	const entrar = async () => {
		const { sessao } = SessaoDoApp.abrir(CLIENTE_ID, new Date())
		await bed.resolve<SessaoRepository>(SessaoRepository).save(sessao)
		return (await emitirTokenDeCliente(CLIENTE_ID, sessao.id.value)).token
	}

	const mandar = async (token?: string) => {
		const resposta = await app.request('/jornada/analise', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-forwarded-for': '10.3.0.1',
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
			body: '{}',
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}

	const preAnalises = () => db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID))
	const dadosDoEnvio = async () => (await eventosDe('enviar_para_analise')).map(e => e.dados)

	it('com correspondente disponível: 200, a pré-análise aberta com ele, e a troca na auditoria', async () => {
		await semearEquipeCompleta()
		await prontoParaMandar()
		const { status, body } = await mandar(await entrar())
		expect(status).toBe(200)
		expect(body).toMatchObject({ estado: 'EM_ANALISE' })
		const [linha, ...resto] = await preAnalises()
		expect(resto).toHaveLength(0)
		expect(linha?.correspondenteId).toBe(CORRESPONDENTE_ID)
		expect(linha?.encerradaEm).toBeNull()
		expect(await dadosDoEnvio()).toEqual([
			{ repetida: false, preAnalise: { correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID } },
		])
	})

	it('sem correspondente disponível: 200 para o cliente, e a pré-análise nasce órfã (E-3b)', async () => {
		await semearCorretores()
		await prontoParaMandar()
		const { status, body } = await mandar(await entrar())
		expect(status).toBe(200)
		expect(body).toMatchObject({ estado: 'EM_ANALISE' })
		const [linha] = await preAnalises()
		expect(linha?.correspondenteId).toBeNull()
		expect(linha?.encerradaEm).toBeNull()
		expect(await dadosDoEnvio()).toEqual([
			// a órfã nova leva o sinal do aviso aos Gerentes (E-3b, task 106.5 E4)
			{
				repetida: false,
				preAnalise: { correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true },
			},
		])
	})

	it('repetido (toque duplo): 200, a mesma pré-análise, e a repetição não mexe nela', async () => {
		await semearEquipeCompleta()
		await prontoParaMandar()
		const token = await entrar()
		await mandar(token)
		const antes = await preAnalises()
		expect((await mandar(token)).status).toBe(200)
		expect(await preAnalises()).toEqual(antes)
		expect((await dadosDoEnvio())[1]).toEqual({ repetida: true })
	})

	it('sem token do app: 401, e nenhuma pré-análise', async () => {
		await semearEquipeCompleta()
		await prontoParaMandar()
		expect((await mandar()).status).toBe(401)
		expect(await preAnalises()).toHaveLength(0)
	})
})

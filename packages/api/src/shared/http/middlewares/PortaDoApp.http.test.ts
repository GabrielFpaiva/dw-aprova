import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { LimiteDeIdentificacao } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { rotasExternas as dispositivoExterno } from '@dispositivo/handlers'
import { INSTANCE_REGISTRY as DISPOSITIVO_REGISTRY } from '@dispositivo/registry'
import { rotasExternas as documentoExterno } from '@documento/handlers'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { rotasExternas as identidadeExterno } from '@identidade/handlers'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { rotasExternas as clienteExterno } from '@identificacao/handlers'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'
import { rotasExternas as interesseExterno } from '@interesse/handlers'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { rotasExternas as jornadaExterno } from '@jornada/handlers'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { semearCorretores, TABELAS, TestBed } from '@test/support'
import { sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'

/**
 * Task 52, camada 1: enquanto não há app do cliente, as rotas de escrita dele respondem como rota que
 * não existe, sem chegar ao usecase. É o que fecha a criação de clientes em massa por CPF gerado e a
 * leitura da jornada de outra pessoa (o token só sai da identificação).
 *
 * Com as rotas e os middlewares reais de cada `external.ts`; o `app` é só o `Router`, sem a autenticação
 * do `createApp`, que pede o Supabase.
 */
const CPF = '52998224725'
const DOCUMENTO = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const ACEITE = { versao: TERMOS_VIGENTES }

const ESCRITAS_DO_APP: { caminho: string; corpo: Record<string, unknown> }[] = [
	{ caminho: '/clientes/identificacao', corpo: { cpf: CPF, aceite: ACEITE } },
	{ caminho: '/clientes/identificacao/contato', corpo: { desafioId: DOCUMENTO, email: 'a@b.com' } },
	{ caminho: '/clientes/identificacao/reenviar', corpo: { desafioId: DOCUMENTO } },
	{ caminho: '/clientes/identificacao/codigo', corpo: { desafioId: DOCUMENTO, codigo: '123456', cpf: CPF } },
	{ caminho: '/clientes/sessao/renovar', corpo: { refreshToken: 'x'.repeat(43) } },
	{ caminho: '/clientes/sessao/encerrar', corpo: { refreshToken: 'x'.repeat(43) } },
	{ caminho: '/jornada/credito', corpo: {} },
	{ caminho: '/documentos/onboarding', corpo: { tipo: 'RG', nomeArquivo: 'rg.pdf', tamanhoBytes: 10 } },
	{ caminho: `/documentos/onboarding/${DOCUMENTO}/confirmar`, corpo: {} },
	{ caminho: '/interesses', corpo: { unidadeId: DOCUMENTO } },
	{
		caminho: '/meus-documentos',
		corpo: {
			tipo: 'EXTRATO_BANCARIO',
			nomeArquivo: 'extrato.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 10,
		},
	},
	{ caminho: `/meus-documentos/${DOCUMENTO}/confirmar`, corpo: {} },
	{ caminho: '/dispositivos', corpo: { token: 'push-token', plataforma: 'ANDROID' } },
	{ caminho: '/dispositivos/remocao', corpo: { token: 'push-token' } },
	{
		caminho: '/identidade',
		corpo: {
			consentimento: ACEITE,
			resultado: 'CONFIRMADO',
			scores: { similaridade: 0.6, antispoof: 0.8, liveness: 0.99 },
			frente: 'AAAA',
			verso: 'AAAA',
		},
	},
	{ caminho: '/jornada/renda', corpo: { tipo: 'FORMAL' } },
	{ caminho: '/jornada/analise', corpo: {} },
	{ caminho: '/jornada/contato', corpo: { nome: 'Maria', whatsapp: '83998765432' } },
	{ caminho: '/jornada/conta', corpo: { nome: 'Maria', whatsapp: '83998765432' } },
	{ caminho: '/jornada/conta', corpo: {} },
]

describe('porta do app do cliente (APP_DO_CLIENTE_ABERTO)', () => {
	let testBed: TestBed
	let app: Hono<HonoEnv>
	const antes = process.env.APP_DO_CLIENTE_ABERTO

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				CLIENTE_REGISTRY,
				IDENTIFICACAO_REGISTRY,
				EQUIPE_REGISTRY,
				LEAD_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				DISPOSITIVO_REGISTRY,
				IDENTIDADE_REGISTRY,
			],
			tables: TABELAS,
			// o `Router` resolve o usecase no container raiz, como nos outros testes de rota
			testContainer: container,
		})
		app = new Hono<HonoEnv>()
		const rota = createRouter(app)
		for (const registrar of [
			jornadaExterno,
			dispositivoExterno,
			clienteExterno,
			documentoExterno,
			interesseExterno,
			identidadeExterno,
		])
			registrar(rota)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		container
			.resolve<LimiteDeIdentificacao>(LimiteDeIdentificacao)
			.configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
	})

	afterEach(() => {
		if (antes === undefined) delete process.env.APP_DO_CLIENTE_ABERTO
		else process.env.APP_DO_CLIENTE_ABERTO = antes
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	// Um IP por pedido: o rate limit por IP das rotas do app não é o assunto aqui (e a bateria toda é "desconhecido").
	let ip = 0
	const postar = async (caminho: string, corpo: Record<string, unknown>) => {
		const resposta = await app.request(caminho, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.1.0.${++ip % 250}` },
			body: JSON.stringify(corpo),
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}

	const linhas = async (tabela: 'cliente' | 'evento_auditoria' | 'lead') =>
		Number((await db.execute<{ n: string }>(sql.raw(`select count(*) as n from ${tabela}`))).rows[0]?.n)

	for (const fechado of [undefined, '', 'false', 'TRUE', '1']) {
		it(`fechado (${JSON.stringify(fechado)}): as escritas do app dão 404, sem cliente nem auditoria`, async () => {
			if (fechado === undefined) delete process.env.APP_DO_CLIENTE_ABERTO
			else process.env.APP_DO_CLIENTE_ABERTO = fechado

			for (const { caminho, corpo } of ESCRITAS_DO_APP)
				expect({ caminho, ...(await postar(caminho, corpo)) }).toEqual({
					caminho,
					status: 404,
					body: { error: 'ROTA_NAO_ENCONTRADA' },
				})
			expect(await linhas('cliente')).toBe(0)
			expect(await linhas('lead')).toBe(0)
			expect(await linhas('evento_auditoria')).toBe(0)
		})
	}

	it('aberto: a identificação abre o desafio (202) e não devolve token nem cria cliente', async () => {
		process.env.APP_DO_CLIENTE_ABERTO = 'true'

		const { status, body } = await postar('/clientes/identificacao', { cpf: CPF, aceite: ACEITE })

		expect(status).toBe(202)
		expect(body).toHaveProperty('desafioId')
		expect(body).not.toHaveProperty('token')
		expect(body).not.toHaveProperty('clienteId')
		expect(await linhas('cliente')).toBe(0)
		expect(await linhas('evento_auditoria')).toBeGreaterThan(0)
	})

	it('aberto: as outras escritas chegam ao usecase (sem token, a recusa é dele)', async () => {
		process.env.APP_DO_CLIENTE_ABERTO = 'true'

		for (const { caminho, corpo } of ESCRITAS_DO_APP.slice(1)) {
			const { body } = await postar(caminho, corpo)
			expect({ caminho, erro: body.error }).not.toEqual({ caminho, erro: 'ROTA_NAO_ENCONTRADA' })
		}
	})

	it('aberto: o sexto pedido do mesmo CPF na hora é 429 IDENTIFICACAO_EM_EXCESSO (task 52, camada 2)', async () => {
		process.env.APP_DO_CLIENTE_ABERTO = 'true'

		for (let i = 0; i < 5; i++)
			expect((await postar('/clientes/identificacao', { cpf: CPF, aceite: ACEITE })).status).toBe(202)
		expect(await postar('/clientes/identificacao', { cpf: CPF, aceite: ACEITE })).toEqual({
			status: 429,
			body: { error: 'IDENTIFICACAO_EM_EXCESSO' },
		})
	})
})

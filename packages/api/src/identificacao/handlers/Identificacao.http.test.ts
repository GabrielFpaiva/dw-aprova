// packages/api/src/identificacao/handlers/Identificacao.http.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { LimiteDeIdentificacao } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { DesafioDeIdentificacao } from '@identificacao/entities'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { DesafioRepository } from '@identificacao/repositories'
import { rotasExternas as jornadaExterno } from '@jornada/handlers'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { cliente } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { identidadeDeCliente } from '@shared/http/middlewares/IdentidadeDeCliente'
import { createRouter } from '@shared/http/Router'
import { SHARED_REGISTRY } from '@shared/registry'
import { CLIENTE_ID, semearCliente, semearCorretores, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasExternas } from './index'

const CPF_CONHECIDO = '52998224725'
const CPF_NOVO = '11144477735'
const ACEITE = { versao: TERMOS_VIGENTES }

/**
 * O aceite da task 29: saber o CPF de alguém não basta para receber token. Pela rota, com o Router e os
 * middlewares reais, e com `APP_DO_CLIENTE_ABERTO=true` (com a porta fechada, tudo é 404 — ver PortaDoApp).
 */
describe('identificação do app por HTTP', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	let email: MockEmailProvider
	const antes = process.env.APP_DO_CLIENTE_ABERTO

	/**
	 * Um IP diferente por pedido: o rate limit por IP (10/min, compartilhado pelas cinco rotas) não é o assunto
	 * daqui, e a bateria inteira vem do mesmo "desconhecido". Os limites por CPF e por desafio seguem valendo.
	 */
	let ip = 0
	const post = (caminho: string, corpo: unknown, token?: string, ipFixo?: string) =>
		app.request(caminho, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-forwarded-for': ipFixo ?? `10.0.${Math.floor(++ip / 250)}.${ip % 250}`,
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
			body: JSON.stringify(corpo),
		})
	/** O código do último e-mail, lido do HTML como o cliente leria. */
	const ultimoCodigo = () => /(\d{6})/.exec(email.enviados.at(-1)?.html ?? '')?.[1] as string

	beforeAll(async () => {
		process.env.APP_DO_CLIENTE_ABERTO = 'true'
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				LEAD_REGISTRY,
				JORNADA_REGISTRY,
				// o GET /jornada lê a primeira leva do app (task 29, frente 4)
				DOCUMENTO_REGISTRY,
				INSTANCE_REGISTRY,
			],
			tables: TABELAS,
			testContainer: container,
		})
		app = new Hono<HonoEnv>()
		// o mesmo middleware que o `createApp` põe: sem ele o token não vira `clienteId` e a jornada dá 401 sempre
		app.use('*', identidadeDeCliente)
		const rota = createRouter(app)
		rotasExternas(rota)
		jornadaExterno(rota)
		email = container.resolve(EmailProvider as never) as MockEmailProvider
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		email.enviados.length = 0
		container.resolve(LimiteDeIdentificacao).configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
	})

	afterAll(async () => {
		if (antes === undefined) delete process.env.APP_DO_CLIENTE_ABERTO
		else process.env.APP_DO_CLIENTE_ABERTO = antes
		await bed.reset()
		await bed.destroy()
	})

	it('nenhum dos três caminhos da identificação devolve token', async () => {
		await semearCliente()
		for (const cpf of [CPF_CONHECIDO, CPF_NOVO]) {
			const r = await post('/clientes/identificacao', { cpf, aceite: ACEITE })
			expect(r.status).toBe(202)
			const corpo = await r.json()
			expect(corpo).not.toHaveProperty('token')
			expect(corpo).not.toHaveProperty('clienteId')
		}
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		const comEmail = await (
			await post('/clientes/identificacao', { cpf: CPF_CONHECIDO, aceite: ACEITE })
		).json()
		expect(comEmail).not.toHaveProperty('token')
	})

	it('sem aceite: 422 TERMOS_DESATUALIZADOS', async () => {
		const r = await post('/clientes/identificacao', { cpf: CPF_NOVO })
		expect(r.status).toBe(422)
		expect(await r.json()).toEqual({ error: 'TERMOS_DESATUALIZADOS' })
	})

	/**
	 * Plano da frente 4, P17: a troca de versão não trava o app instalado antes, que manda a `2026-10` ou a `2026-11` (a
	 * da Didit, spec de 17/11).
	 */
	it('o app de antes, com os termos 2026-10 ou 2026-11, abre o desafio; a 2026-09 não', async () => {
		for (const versao of ['2026-10', '2026-11'])
			expect((await post('/clientes/identificacao', { cpf: CPF_NOVO, aceite: { versao } })).status).toBe(202)
		const velha = await post('/clientes/identificacao', { cpf: CPF_NOVO, aceite: { versao: '2026-09' } })
		expect(velha.status).toBe(422)
		expect(await velha.json()).toEqual({ error: 'TERMOS_DESATUALIZADOS' })
	})

	it('o desafio aberto com outra versão dos termos: 422 TERMOS_DESATUALIZADOS no código certo, sem token', async () => {
		const velho = DesafioDeIdentificacao.abrir({
			cpf: CPF_NOVO,
			clienteId: null,
			destino: 'maria@gmail.com',
			agora: new Date(),
			termosVersao: '2025-01',
		})
		velho.enviarCodigo('123456', new Date())
		await bed.resolve<DesafioRepository>(DesafioRepository).save(velho)

		const r = await post('/clientes/identificacao/codigo', {
			desafioId: velho.id.value,
			codigo: '123456',
			cpf: CPF_NOVO,
		})
		expect(r.status).toBe(422)
		expect(await r.json()).toEqual({ error: 'TERMOS_DESATUALIZADOS' })
	})

	it('só o código certo dá o token, e ele abre a jornada como antes', async () => {
		const { desafioId } = (await (
			await post('/clientes/identificacao', { cpf: CPF_NOVO, aceite: ACEITE })
		).json()) as {
			desafioId: string
		}
		await post('/clientes/identificacao/contato', { desafioId, email: 'maria@gmail.com' })

		const errado = await post('/clientes/identificacao/codigo', {
			desafioId,
			codigo: '000000',
			cpf: CPF_NOVO,
		})
		expect(errado.status).toBe(422)

		const certo = await post('/clientes/identificacao/codigo', {
			desafioId,
			codigo: ultimoCodigo(),
			cpf: CPF_NOVO,
		})
		expect(certo.status).toBe(200)
		const { token, refreshToken } = (await certo.json()) as {
			token: string
			refreshToken: string
		}
		expect(refreshToken).toBeTruthy()

		// Desde a frente 3 a jornada nasce na verificação: o token abre o GET /jornada direto. Sem nome nem telefone, o
		// cliente novo vai ao contato (task 119, D-2).
		const jornada = await app.request('/jornada', { headers: { authorization: `Bearer ${token}` } })
		expect(jornada.status).toBe(200)
		expect(await jornada.json()).toMatchObject({ estado: 'CPF_INFORMADO', telaAtual: '05K-dados-de-contato' })
	})

	it('o refresh renova, e o antigo usado de novo depois de 10 min dá 401 e derruba o novo, token curto inclusive', async () => {
		const { desafioId } = (await (
			await post('/clientes/identificacao', { cpf: CPF_NOVO, aceite: ACEITE })
		).json()) as {
			desafioId: string
		}
		await post('/clientes/identificacao/contato', { desafioId, email: 'maria@gmail.com' })
		const { refreshToken: antigo } = (await (
			await post('/clientes/identificacao/codigo', { desafioId, codigo: ultimoCodigo(), cpf: CPF_NOVO })
		).json()) as { refreshToken: string }

		const renovado = await post('/clientes/sessao/renovar', { refreshToken: antigo })
		expect(renovado.status).toBe(200)
		const { refreshToken: novo, token: curto } = (await renovado.json()) as {
			refreshToken: string
			token: string
		}
		const jornada = () => app.request('/jornada', { headers: { authorization: `Bearer ${curto}` } })
		// vivo, o token curto identifica o cliente e lê a jornada que nasceu na verificação (frente 3)
		expect((await jornada()).status).toBe(200)

		// passados os 10 min da repetição tolerada, o reuso é alarme
		setSystemTime(new Date(Date.now() + 10 * 60_000 + 1_000))
		try {
			expect((await post('/clientes/sessao/renovar', { refreshToken: antigo })).status).toBe(401)
			expect((await post('/clientes/sessao/renovar', { refreshToken: novo })).status).toBe(401)
			// a sessão caiu, e o token curto que saiu dela cai junto, antes dos 30 minutos
			expect((await jornada()).status).toBe(401)
		} finally {
			setSystemTime()
		}
	})

	it('o desafio de CPF conhecido não aceita contato do chamador', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		const { desafioId } = (await (
			await post('/clientes/identificacao', { cpf: CPF_CONHECIDO, aceite: ACEITE })
		).json()) as {
			desafioId: string
		}
		const r = await post('/clientes/identificacao/contato', { desafioId, email: 'ladrao@x.com' })
		expect(r.status).toBe(404)
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com'])
	})

	it('o código errado por HTTP conta: a tentativa fica gravada, não some com o erro', async () => {
		const { desafioId } = (await (
			await post('/clientes/identificacao', { cpf: CPF_NOVO, aceite: ACEITE })
		).json()) as {
			desafioId: string
		}
		await post('/clientes/identificacao/contato', { desafioId, email: 'maria@gmail.com' })

		const primeiro = await post('/clientes/identificacao/codigo', {
			desafioId,
			codigo: '000000',
			cpf: CPF_NOVO,
		})
		expect(primeiro.status).toBe(422)
		expect(await primeiro.json()).toMatchObject({ error: 'CODIGO_INVALIDO', tentativasRestantes: '4' })

		const segundo = await post('/clientes/identificacao/codigo', {
			desafioId,
			codigo: '000000',
			cpf: CPF_NOVO,
		})
		expect(await segundo.json()).toMatchObject({ error: 'CODIGO_INVALIDO', tentativasRestantes: '3' })
	})

	it('esgotar o limite da identificação num IP não derruba a renovação do mesmo IP', async () => {
		const mesmoIp = '192.168.7.7'
		let ultima: Response | undefined
		for (let i = 0; i < 11; i++)
			ultima = await post('/clientes/identificacao', { cpf: CPF_NOVO, aceite: ACEITE }, undefined, mesmoIp)
		// 429 do limite por IP (e não o por CPF, que é IDENTIFICACAO_EM_EXCESSO)
		expect(await ultima?.json()).toEqual({ error: 'MUITAS_REQUISICOES' })

		const renovar = await post(
			'/clientes/sessao/renovar',
			{ refreshToken: 'x'.repeat(43) },
			undefined,
			mesmoIp,
		)
		expect(renovar.status).toBe(401)
	})
})

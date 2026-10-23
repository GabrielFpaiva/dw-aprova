import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoCivil } from '@cliente/enums'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { TipoDocumento } from '@documento/enums'
import { exigencias } from '@documento/objects'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { ListarDocumentosDoCliente } from '@documento/usecases'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { emitirTokenDeCliente, Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { identidadeDeCliente } from '@shared/http/middlewares/IdentidadeDeCliente'
import { createRouter } from '@shared/http/Router'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	ADMIN_ID,
	CLIENTE_ID,
	eventosDe,
	semearCliente,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasExternas } from './external'

/**
 * Task 106, frente D: `PUT /cliente/estado-civil` pelas rotas reais, com o middleware de identidade de verdade e a
 * porta do app (`APP_DO_CLIENTE_ABERTO`). O `app` é só o `Router`, sem a autenticação do Hub, que pede o Supabase.
 */
describe('cliente · PUT /cliente/estado-civil (task 106, D)', () => {
	let testBed: TestBed
	let app: Hono<HonoEnv>
	const antes = process.env.APP_DO_CLIENTE_ABERTO

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				IDENTIFICACAO_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
			],
			tables: TABELAS,
			// o `Router` resolve o usecase no container raiz, como nos outros testes de rota
			testContainer: container,
		})
		app = new Hono<HonoEnv>()
		app.use('*', identidadeDeCliente)
		rotasExternas(createRouter(app))
	})

	beforeEach(async () => {
		await testBed.reset()
		process.env.APP_DO_CLIENTE_ABERTO = 'true'
		await semearCorretores()
		await semearCliente()
	})

	afterEach(() => {
		if (antes === undefined) delete process.env.APP_DO_CLIENTE_ABERTO
		else process.env.APP_DO_CLIENTE_ABERTO = antes
	})

	afterAll(async () => {
		await testBed.reset()
		await testBed.destroy()
	})

	async function entrar(clienteId = CLIENTE_ID) {
		const { sessao } = SessaoDoApp.abrir(clienteId, new Date())
		await testBed.resolve<SessaoRepository>(SessaoRepository).save(sessao)
		return (await emitirTokenDeCliente(clienteId, sessao.id.value)).token
	}

	const declarar = async (corpo: Record<string, unknown>, token?: string) => {
		const resposta = await app.request('/cliente/estado-civil', {
			method: 'PUT',
			headers: {
				'Content-Type': 'application/json',
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
			body: JSON.stringify(corpo),
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}

	const jornadaEm = async (estado: EstadoJornada) =>
		testBed
			.resolve<JornadaRepository>(JornadaRepository)
			.save(
				Jornada.restore({ id: crypto.randomUUID(), clienteId: CLIENTE_ID, estado, documentosEnviados: 0 }),
			)

	it('porta fechada: 404 ROTA_NAO_ENCONTRADA, sem chegar ao usecase', async () => {
		const token = await entrar()
		for (const fechado of [undefined, '', 'false', 'TRUE', '1']) {
			if (fechado === undefined) delete process.env.APP_DO_CLIENTE_ABERTO
			else process.env.APP_DO_CLIENTE_ABERTO = fechado

			expect(await declarar({ estadoCivil: 'CASADO' }, token)).toEqual({
				status: 404,
				body: { error: 'ROTA_NAO_ENCONTRADA' },
			})
		}
		expect(await eventosDe('declarar_estado_civil')).toHaveLength(0)
		expect(
			(await testBed.resolve<ClienteRepository>(ClienteRepository).findById(CLIENTE_ID))?.estadoCivil,
		).toBeNull()
	})

	it('sem token: 401 NAO_AUTENTICADO', async () => {
		expect(await declarar({ estadoCivil: 'CASADO' })).toEqual({
			status: 401,
			body: { error: 'NAO_AUTENTICADO' },
		})
	})

	it('o corpo sem estado civil válido é 400', async () => {
		const token = await entrar()
		expect((await declarar({ estadoCivil: 'NOIVO' }, token)).status).toBe(400)
		expect((await declarar({}, token)).status).toBe(400)
	})

	it('declara: 200 { estadoCivil }, grava no cliente e audita com o cliente por autor', async () => {
		const token = await entrar()

		expect(await declarar({ estadoCivil: 'CASADO' }, token)).toEqual({
			status: 200,
			body: { estadoCivil: 'CASADO' },
		})

		expect(
			(await testBed.resolve<ClienteRepository>(ClienteRepository).findById(CLIENTE_ID))?.estadoCivil,
		).toBe(EstadoCivil.CASADO)
		expect((await eventosDe('declarar_estado_civil'))[0]).toMatchObject({
			dados: { de: null, para: 'CASADO' },
			autorTipo: 'CLIENTE',
			autorId: CLIENTE_ID,
		})
	})

	it('o 409 ESTADO_CIVIL_JA_DECLARADO sai da rota, com o estado civil declarado e o processo andando', async () => {
		const token = await entrar()
		await declarar({ estadoCivil: 'SOLTEIRO' }, token)
		await jornadaEm(EstadoJornada.EM_ANALISE)

		expect(await declarar({ estadoCivil: 'CASADO' }, token)).toEqual({
			status: 409,
			body: { error: 'ESTADO_CIVIL_JA_DECLARADO' },
		})
	})

	/**
	 * C-D10, o aceite do ClickUp: o cliente novo do app declara CASADO pelo app; a segunda leva pede a certidão do
	 * estado civil; e a leitura da B09 devolve CASADO sem o corretor ter declarado.
	 */
	it('ponta a ponta: o cliente declara CASADO, a segunda leva pede a certidão e a B09 lê CASADO', async () => {
		await jornadaEm(EstadoJornada.IDENTIDADE_CONFIRMADA)
		const token = await entrar()

		expect((await declarar({ estadoCivil: 'CASADO' }, token)).status).toBe(200)

		const cliente = await testBed.resolve<ClienteRepository>(ClienteRepository).findById(CLIENTE_ID)
		expect(cliente?.estadoCivil).toBe(EstadoCivil.CASADO)
		expect(exigencias('SEGUNDA', { renda: null, estadoCivil: cliente?.estadoCivil ?? null })).toEqual([
			{ tipo: TipoDocumento.CERTIDAO_ESTADO_CIVIL, quantidade: 1 },
		])

		const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
		const listar = testBed.resolve<ListarDocumentosDoCliente>(ListarDocumentosDoCliente)
		const b09 = await listar.execute({ id: CLIENTE_ID }, gerente)
		expect(b09.estadoCivil).toBe(EstadoCivil.CASADO)
	})
})

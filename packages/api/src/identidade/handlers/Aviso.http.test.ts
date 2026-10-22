import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { INSTANCE_REGISTRY } from '@identidade/registry'
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { AbrirSessaoDeIdentidade } from '@identidade/usecases'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import {
	assinarAviso,
	DOCUMENTO_DE_TESTE,
	type MockProvaDeVidaProvider,
	ProvaDeVidaProvider,
	SEGREDO_DO_MOCK,
} from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	DocumentoStorage,
	MockDocumentoStorage,
	type StorageErrors,
	SupabaseDocumentoStorage,
} from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasExternas } from './index'

/**
 * O aviso da Didit (task 29, frente 4) por HTTP, com a rota e o middleware de verdade: a assinatura é conferida nos
 * bytes crus do corpo, e a decisão vem da API da Didit, nunca do corpo.
 */
describe('POST /webhooks/didit', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	let didit: MockProvaDeVidaProvider
	let jornadas: JornadaRepository
	let sessoes: SessaoDeIdentidadeRepository
	let sessao: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				INSTANCE_REGISTRY,
				// a decisão reavalia a pré-análise (task 106.5): os repositórios da escolha e dos fatos
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
			testContainer: container,
		})
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		container.registerSingleton(DocumentoStorage as any, MockDocumentoStorage)
		app = new Hono<HonoEnv>()
		rotasExternas(createRouter(app))
		didit = bed.resolve(ProvaDeVidaProvider)
		jornadas = bed.resolve(JornadaRepository)
		sessoes = bed.resolve(SessaoDeIdentidadeRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		didit.configurado = true
		didit.cenario = 'APROVADA'
		didit.imagens = { frente: DOCUMENTO_DE_TESTE, verso: null }
		const j = Jornada.create({ clienteId: CLIENTE_ID })
		j.liberadaSemConsulta()
		await jornadas.save(j)
		const { url } = await bed
			.resolve<AbrirSessaoDeIdentidade>(AbrirSessaoDeIdentidade)
			.execute({ consentimento: { versao: TERMOS_VIGENTES } }, { clienteId: CLIENTE_ID })
		sessao = url.slice('mock:'.length)
	})

	afterAll(async () => {
		await bed.reset()
		// o container raiz volta ao storage do modo `integration` para os outros arquivos da bateria
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		container.registerSingleton(DocumentoStorage as any, SupabaseDocumentoStorage)
		await bed.destroy()
	})

	const avisar = (
		corpo: object | string,
		segredo = SEGREDO_DO_MOCK,
		segundos = Math.floor(Date.now() / 1000),
	) => {
		const cru = typeof corpo === 'string' ? corpo : JSON.stringify(corpo)
		return app.request('/webhooks/didit', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-signature': assinarAviso(cru, segredo),
				'x-timestamp': String(segundos),
			},
			body: cru,
		})
	}
	const estado = async () => (await jornadas.findByClienteId(CLIENTE_ID))?.estado

	it('assinado: busca a decisão pela API e aplica', async () => {
		const r = await avisar({
			session_id: sessao,
			event_id: 'e-1',
			status: 'Approved',
			webhook_type: 'status.updated',
		})
		expect(r.status).toBe(200)
		expect(await r.json()).toEqual({ recebido: true })
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})

	it('o corpo não manda: o aviso diz Approved, a API diz recusado, vale a API', async () => {
		didit.cenario = 'ROSTO_RECUSADO'
		await avisar({
			session_id: sessao,
			event_id: 'e-1',
			status: 'Approved',
			decision: { status: 'Approved' },
		})
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
	})

	it('assinatura errada: 401, sem perguntar à Didit', async () => {
		didit.consultas = 0
		const r = await avisar({ session_id: sessao, event_id: 'e-1' }, 'outro-segredo')
		expect(r.status).toBe(401)
		expect(await r.json()).toEqual({ error: 'AVISO_INVALIDO' })
		expect(didit.consultas).toBe(0)
	})

	it('horário velho: 401, sem perguntar à Didit', async () => {
		didit.consultas = 0
		const r = await avisar(
			{ session_id: sessao, event_id: 'e-1' },
			SEGREDO_DO_MOCK,
			Math.floor(Date.now() / 1000) - 301,
		)
		expect(r.status).toBe(401)
		expect(didit.consultas).toBe(0)
	})

	it('assinado, mas de outro tipo (sem sessão ou sem evento): 200 e nada, senão a Didit repete (J7)', async () => {
		didit.consultas = 0
		for (const corpo of [
			{ webhook_type: 'user.status.updated', event_id: 'e-2' },
			{ session_id: sessao },
			'nada',
		]) {
			const r = await avisar(corpo)
			expect(r.status).toBe(200)
		}
		expect(didit.consultas).toBe(0)
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('o mesmo evento duas vezes (a Didit repete): a segunda não pergunta à Didit', async () => {
		didit.cenario = 'EM_ANDAMENTO'
		await avisar({ session_id: sessao, event_id: 'e-1' })
		didit.consultas = 0
		await avisar({ session_id: sessao, event_id: 'e-1' })
		expect(didit.consultas).toBe(0)
		expect((await sessoes.findBySessaoDidit(sessao))?.decidida).toBe(false)
	})

	it('sessão que a API não conhece: 200 e nada muda', async () => {
		const r = await avisar({ session_id: 'nao-existe', event_id: 'e-9' })
		expect(r.status).toBe(200)
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('sem a Didit configurada: 404', async () => {
		didit.configurado = false
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(404)
	})

	it('a Didit fora do ar ao buscar a decisão: 503, para ela repetir o aviso', async () => {
		didit.cenario = 'INDISPONIVEL'
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(503)
		didit.cenario = 'APROVADA'
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(200)
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})

	it('a imagem que não baixa agora: 503, e a repetição aplica (Review Focus 2)', async () => {
		didit.cenario = 'IMAGEM_FALHA'
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(503)
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
		didit.cenario = 'APROVADA'
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(200)
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})

	it('o storage mal configurado (403): 503 para a Didit repetir, e a sessão segue sem decisão (J6, revisão da #292)', async () => {
		const storage = container.resolve(DocumentoStorage as never) as MockDocumentoStorage
		storage.falharAoEnviar = new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { status: 403 })
		const erros: string[] = []
		const original = console.error
		console.error = (...partes: unknown[]) => void erros.push(partes.map(String).join(' '))
		try {
			expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(503)
		} finally {
			console.error = original
			storage.falharAoEnviar = null
		}
		expect(erros.join('\n')).toContain('ALERTA')
		expect((await sessoes.findBySessaoDidit(sessao))?.decidida).toBe(false)
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(200)
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})
})

import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { consultaSerasa, lead } from '@shared/db/drizzle/schema'
import {
	BUREAU_MOCK_REGISTRY,
	BUREAU_NAO_CONFIGURADO_REGISTRY,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { AvaliarCreditoDaJornada } from './AvaliarCreditoDaJornada'

describe('AvaliarCreditoDaJornada', () => {
	let bed: TestBed
	let usecase: AvaliarCreditoDaJornada
	let bureau: MockConsultaCreditoProvider
	let jornadas: JornadaRepository
	let clienteId: string
	const doApp = () => ({ clienteId })

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				LEAD_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = bed.resolve(AvaliarCreditoDaJornada)
		bureau = bed.resolve(ConsultaCreditoProvider)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.cenario = 'LIBERA'
		bureau.consultados.length = 0
		const cliente = Cliente.create({ cpf: '52998224725' })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await jornadas.save(Jornada.create({ clienteId }))
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('liberado: o app segue para a identidade', async () => {
		expect(await usecase.execute({}, doApp())).toEqual({
			estado: EstadoJornada.PODE_CONTINUAR,
			telaAtual: TelaId.IDENTIDADE_INTRO,
		})
	})

	it('bloqueado: tela de precisa avaliar, e lead aberto sem corretor (regra atual)', async () => {
		bureau.cenario = 'BLOQUEIA'
		const saida = await usecase.execute({}, doApp())

		expect(saida.telaAtual).toBe(TelaId.RESULTADO_PRECISA_AVALIAR)
		expect(await db.select().from(lead)).toHaveLength(1)
		const [evento] = await eventosDe('aplicar_resultado_de_credito')
		expect(evento?.autorTipo).toBe('CLIENTE')
	})

	it('sem resposta: continua analisando', async () => {
		bureau.cenario = 'FALHA'
		expect((await usecase.execute({}, doApp())).telaAtual).toBe(TelaId.ANALISANDO)
	})

	it('chamada repetida depois do resultado não vai ao bureau de novo', async () => {
		await usecase.execute({}, doApp())
		const segunda = await usecase.execute({}, doApp())

		expect(segunda.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		expect(bureau.consultados).toHaveLength(1)
	})

	it('sem token de cliente é NAO_AUTENTICADO; sem jornada, JORNADA_NAO_ENCONTRADA', async () => {
		expect((await usecase.execute({}, {}).catch(e => e)).code).toBe('NAO_AUTENTICADO')
		expect((await usecase.execute({}, { clienteId: crypto.randomUUID() }).catch(e => e)).code).toBe(
			'JORNADA_NAO_ENCONTRADA',
		)
	})
})

/** Sem a credencial do Serasa: o app de antes da consulta, parado na tela de análise. */
describe('AvaliarCreditoDaJornada sem bureau configurado', () => {
	let bed: TestBed
	let usecase: AvaliarCreditoDaJornada
	let clienteId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				LEAD_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_NAO_CONFIGURADO_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = bed.resolve(AvaliarCreditoDaJornada)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = Cliente.create({ cpf: '52998224725' })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await bed.resolve<JornadaRepository>(JornadaRepository).save(Jornada.create({ clienteId }))
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('devolve a jornada em CPF_INFORMADO, sem consulta gravada', async () => {
		expect(await usecase.execute({}, { clienteId })).toEqual({
			estado: EstadoJornada.CPF_INFORMADO,
			telaAtual: TelaId.ANALISANDO,
		})
		expect(await db.select().from(consultaSerasa)).toHaveLength(0)
	})
})

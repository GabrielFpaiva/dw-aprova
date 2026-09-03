import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TipoRenda } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { TestBed } from '@test/support'
import { JornadaRepository } from './JornadaRepository'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('JornadaRepository', () => {
	let testBed: TestBed
	let repository: JornadaRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: ['jornada'],
		})
		repository = testBed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve null quando o cliente não tem jornada', async () => {
		expect(await repository.findByClienteId(CLIENTE_ID)).toBeNull()
	})

	it('salva e lê de volta pelo cliente', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida).not.toBeNull()
		expect(lida?.estado).toBe(EstadoJornada.CPF_INFORMADO)
		expect(lida?.clienteId.value).toBe(CLIENTE_ID)
	})

	it('lê de volta pelo id', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)

		expect((await repository.findById(jornada.id.value))?.id.value).toBe(jornada.id.value)
	})

	it('preserva o estado avançado', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.escolherTipoRenda(TipoRenda.AUTONOMO)
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida?.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(lida?.tipoRenda).toBe(TipoRenda.AUTONOMO)
		expect(lida?.documentosEnviados).toBe(1)
	})

	it('atualiza em vez de duplicar', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)
		jornada.serasaLiberou()
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida?.id.value).toBe(jornada.id.value)
		expect(lida?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})
})

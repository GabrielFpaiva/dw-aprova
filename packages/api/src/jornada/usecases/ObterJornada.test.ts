import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TestBed } from '@test/support'
import { ObterJornada } from './ObterJornada'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('ObterJornada', () => {
	let testBed: TestBed
	let repository: JornadaRepository
	let obterJornada: ObterJornada

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: ['jornada'],
		})
		repository = testBed.resolve(JornadaRepository)
		obterJornada = testBed.resolve(ObterJornada)
	})

	beforeEach(async () => {
		await testBed.reset()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('erra quando o cliente não tem jornada', async () => {
		const { error } = await tryCatchAsync(() => obterJornada.execute({ clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('JORNADA_NAO_ENCONTRADA')
	})

	it('devolve estado e tela de quem acabou de informar o CPF', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))

		const out = await obterJornada.execute({ clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.CPF_INFORMADO)
		expect(out.telaAtual).toBe(TelaId.ANALISANDO)
		expect(out.tipoRenda).toBeNull()
		expect(out.documentosEnviados).toBe(0)
		expect(out.documentosExigidos).toBe(4)
	})

	it('devolve a tela de extratos para autônomo com documento pendente', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.escolherTipoRenda(TipoRenda.AUTONOMO)
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const out = await obterJornada.execute({ clienteId: CLIENTE_ID })

		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_AUTONOMO)
		expect(out.tipoRenda).toBe(TipoRenda.AUTONOMO)
		expect(out.documentosEnviados).toBe(1)
	})
})

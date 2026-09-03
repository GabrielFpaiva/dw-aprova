import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TestBed } from '@test/support'
import { IniciarJornada } from './IniciarJornada'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('IniciarJornada', () => {
	let testBed: TestBed
	let repository: JornadaRepository
	let iniciarJornada: IniciarJornada

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: ['jornada'],
		})
		repository = testBed.resolve(JornadaRepository)
		iniciarJornada = testBed.resolve(IniciarJornada)
	})

	beforeEach(async () => {
		await testBed.reset()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria a jornada em CPF_INFORMADO', async () => {
		const { jornadaId } = await iniciarJornada.execute({ clienteId: CLIENTE_ID })

		expect((await repository.findById(jornadaId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('recusa iniciar duas vezes para o mesmo cliente', async () => {
		await iniciarJornada.execute({ clienteId: CLIENTE_ID })

		const { error } = await tryCatchAsync(() => iniciarJornada.execute({ clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('JORNADA_JA_INICIADA')
	})

	it('recusa clienteId que não é uuid', async () => {
		const { error } = await tryCatchAsync(() => iniciarJornada.execute({ clienteId: 'nao-e-uuid' }))

		expect(error).not.toBeNull()
	})
})

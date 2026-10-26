import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoCivil } from '@cliente/enums'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ZodError } from 'zod'
import { DeclararEstadoCivil } from './DeclararEstadoCivil'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/**
 * Task 105: a certidão da segunda leva sai do estado civil, e quem entrou pelo app, por lead ou antes da
 * task 57 não o tem. O corretor declara na B09, como a renda.
 */
describe('DeclararEstadoCivil', () => {
	let bed: TestBed
	let usecase: DeclararEstadoCivil
	let clientes: ClienteRepository
	let clienteId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usecase = bed.resolve(DeclararEstadoCivil)
		clientes = bed.resolve<ClienteRepository>(ClienteRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		clienteId = (await criarCliente({ corretorId: CORRETOR_ID, cpf: '52998224725' })).id
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('o corretor da carteira declara, e a auditoria guarda de e para', async () => {
		expect(await usecase.execute({ id: clienteId, estadoCivil: EstadoCivil.CASADO }, corretor)).toEqual({
			estadoCivil: EstadoCivil.CASADO,
		})
		expect((await clientes.findById(clienteId))?.estadoCivil).toBe(EstadoCivil.CASADO)
		expect((await eventosDe('declarar_estado_civil'))[0]).toMatchObject({
			entidade: 'cliente',
			entidadeId: clienteId,
			clienteId,
			dados: { de: null, para: 'CASADO' },
		})
	})

	it('trocar guarda o anterior em de', async () => {
		await usecase.execute({ id: clienteId, estadoCivil: EstadoCivil.SOLTEIRO }, corretor)
		await usecase.execute({ id: clienteId, estadoCivil: EstadoCivil.UNIAO_ESTAVEL }, corretor)

		const [, troca] = await eventosDe('declarar_estado_civil')
		expect(troca?.dados).toEqual({ de: 'SOLTEIRO', para: 'UNIAO_ESTAVEL' })
	})

	it('corretor de outra carteira recebe CLIENTE_NAO_ENCONTRADO, e nada muda', async () => {
		const { error } = await tryCatchAsync(() =>
			usecase.execute({ id: clienteId, estadoCivil: EstadoCivil.CASADO }, outroCorretor),
		)
		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
		expect((await clientes.findById(clienteId))?.estadoCivil).toBeNull()
	})

	it('valor fora da lista é entrada inválida', async () => {
		const { error } = await tryCatchAsync(() =>
			usecase.execute({ id: clienteId, estadoCivil: 'NOIVO' } as never, corretor),
		)
		expect(error).toBeInstanceOf(ZodError)
	})

	/** #343 (gerente opera como corretor): o Gerente declara no cliente de outra carteira; o correspondente segue de fora. */
	it('o Gerente declara o estado civil do cliente de outra carteira, e o correspondente é recusado', async () => {
		await usecase.execute({ id: clienteId, estadoCivil: EstadoCivil.CASADO }, gerente)
		expect((await clientes.findById(clienteId))?.estadoCivil).toBe(EstadoCivil.CASADO)

		const { error } = await tryCatchAsync(() =>
			usecase.execute(
				{ id: clienteId, estadoCivil: EstadoCivil.SOLTEIRO },
				{ usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
			),
		)
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		expect((await clientes.findById(clienteId))?.estadoCivil).toBe(EstadoCivil.CASADO)
	})
})

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ObterCliente } from './ObterCliente'

const CPF_A = '52998224725'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'pessoa@dwimoveisjp.com.br', papel },
})

describe('ObterCliente', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let obterCliente: ObterCliente
	let clienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		obterCliente = testBed.resolve(ObterCliente)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await repository.save(cliente)
		clienteId = cliente.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve o cliente da própria carteira', async () => {
		const cliente = await obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR))

		expect(cliente.cpf).toBe(CPF_A)
	})

	it('o administrador geral alcança qualquer um', async () => {
		const cliente = await obterCliente.execute({ id: clienteId }, como(Papel.ADMIN_GERAL))

		expect(cliente.id).toBe(clienteId)
	})

	it('o corretor não alcança carteira alheia, e o erro não revela que o cliente existe', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR, OUTRO_CORRETOR)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('o correspondente não alcança ninguém, com o mesmo erro', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: clienteId }, como(Papel.CORRESPONDENTE)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('id que não existe dá o mesmo erro', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: '00000000-0000-4000-8000-000000000000' }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})
})

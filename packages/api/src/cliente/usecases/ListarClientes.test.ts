import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ListarClientes } from './ListarClientes'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'pessoa@dwimoveisjp.com.br', papel },
})

describe('ListarClientes', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let listarClientes: ListarClientes

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		listarClientes = testBed.resolve(ListarClientes)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await repository.save(Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID }))
		await repository.save(Cliente.create({ cpf: CPF_B, corretorId: OUTRO_CORRETOR }))
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o administrador geral vê todos', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.ADMIN_GERAL))

		expect(clientes).toHaveLength(2)
	})

	it('o corretor vê só a própria carteira', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.CORRETOR))

		expect(clientes).toHaveLength(1)
		expect(clientes[0]?.cpf).toBe(CPF_A)
	})

	it('o correspondente vê vazio enquanto Negociacao não existe', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.CORRESPONDENTE))

		expect(clientes).toEqual([])
	})

	it('o administrador de imóveis é barrado antes de chegar ao domínio', async () => {
		const { error } = await tryCatchAsync(() => listarClientes.execute({}, como(Papel.ADMIN_IMOVEIS)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('sem sessão não passa', async () => {
		const { error } = await tryCatchAsync(() => listarClientes.execute({}, {}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})

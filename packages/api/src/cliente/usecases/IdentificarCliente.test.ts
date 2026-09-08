import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { semearCorretores, TABELAS, TestBed } from '@test/support'
import { IdentificarCliente } from './IdentificarCliente'

const CPF_VALIDO = '52998224725'

describe('IdentificarCliente', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let identificarCliente: IdentificarCliente

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		identificarCliente = testBed.resolve(IdentificarCliente)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria o cliente quando o CPF é novo', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect((await repository.findById(clienteId))?.cpf.value).toBe(CPF_VALIDO)
	})

	it('aceita CPF com máscara', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: '529.982.247-25' })

		expect((await repository.findById(clienteId))?.cpf.value).toBe(CPF_VALIDO)
	})

	it('devolve o mesmo cliente quando o CPF já existe', async () => {
		const primeiro = await identificarCliente.execute({ cpf: CPF_VALIDO })
		const segundo = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect(segundo.clienteId).toBe(primeiro.clienteId)
	})

	it('não cria um segundo cliente para o mesmo CPF', async () => {
		await identificarCliente.execute({ cpf: CPF_VALIDO })
		await identificarCliente.execute({ cpf: '529.982.247-25' })

		expect(await repository.findMany({ tipo: 'TODOS' })).toHaveLength(1)
	})

	it('recusa CPF inválido', async () => {
		const { error } = await tryCatchAsync(() => identificarCliente.execute({ cpf: '11111111111' }))

		expect(error).not.toBeNull()
	})

	it('roda sem sessão, porque acontece antes de existir conta', async () => {
		const { error } = await tryCatchAsync(() => identificarCliente.execute({ cpf: CPF_VALIDO }, {}))

		expect(error).toBeNull()
	})

	it('não troca o dono de quem já tem carteira', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })
		const antes = (await repository.findById(clienteId))?.corretorId?.value ?? null

		await identificarCliente.execute({ cpf: CPF_VALIDO, codigoCorretor: 'ABC123' })

		expect((await repository.findById(clienteId))?.corretorId?.value ?? null).toBe(antes)
	})
})

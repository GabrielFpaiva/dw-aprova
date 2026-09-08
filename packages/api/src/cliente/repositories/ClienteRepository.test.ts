import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ClienteRepository } from './ClienteRepository'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

describe('ClienteRepository', () => {
	let testBed: TestBed
	let repository: ClienteRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('grava e lê pelo id', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		await repository.save(cliente)

		expect((await repository.findById(cliente.id.value))?.cpf.value).toBe(CPF_A)
	})

	it('acha pelo CPF, que é como o app identifica a pessoa', async () => {
		await repository.save(Cliente.create({ cpf: CPF_A }))

		expect((await repository.findByCpf(CPF_A))?.cpf.value).toBe(CPF_A)
	})

	it('acha pelo CPF mesmo quando vem com máscara', async () => {
		await repository.save(Cliente.create({ cpf: CPF_A }))

		expect((await repository.findByCpf('529.982.247-25'))?.cpf.value).toBe(CPF_A)
	})

	it('devolve null quando o CPF não tem cliente', async () => {
		expect(await repository.findByCpf(CPF_B)).toBeNull()
	})

	it('regrava o mesmo cliente sem duplicar', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		await repository.save(cliente)

		cliente.informarDados({ nome: 'Maria Souza' })
		await repository.save(cliente)

		expect((await repository.findById(cliente.id.value))?.nome).toBe('Maria Souza')
		expect(await repository.findMany({ tipo: 'TODOS' })).toHaveLength(1)
	})

	it('preserva a carteira na ida e na volta', async () => {
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await repository.save(cliente)

		expect((await repository.findById(cliente.id.value))?.corretorId?.value).toBe(CORRETOR_ID)
	})

	describe('insertOrFind', () => {
		it('insere quem ainda não existe', async () => {
			const cliente = Cliente.create({ cpf: CPF_A })

			const persistido = await repository.insertOrFind(cliente)

			expect(persistido.id.value).toBe(cliente.id.value)
			expect((await repository.findByCpf(CPF_A))?.id.value).toBe(cliente.id.value)
		})

		it('devolve o cliente que já tem aquele CPF em vez de estourar', async () => {
			const primeiro = Cliente.create({ cpf: CPF_A })
			await repository.save(primeiro)

			const persistido = await repository.insertOrFind(Cliente.create({ cpf: CPF_A }))

			expect(persistido.id.value).toBe(primeiro.id.value)
			expect(await repository.findMany({ tipo: 'TODOS' })).toHaveLength(1)
		})

		it('não sobrescreve os dados de quem já existe', async () => {
			const primeiro = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
			primeiro.informarDados({ nome: 'Maria Souza' })
			await repository.save(primeiro)

			await repository.insertOrFind(Cliente.create({ cpf: CPF_A }))

			const lido = await repository.findByCpf(CPF_A)
			expect(lido?.nome).toBe('Maria Souza')
			expect(lido?.corretorId?.value).toBe(CORRETOR_ID)
		})
	})

	describe('findMany', () => {
		it('TODOS devolve a base inteira', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A }))
			await repository.save(Cliente.create({ cpf: CPF_B }))

			expect(await repository.findMany({ tipo: 'TODOS' })).toHaveLength(2)
		})

		it('NENHUM devolve vazio sem nem consultar', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A }))

			expect(await repository.findMany({ tipo: 'NENHUM' })).toEqual([])
		})

		it('CARTEIRA devolve só quem é do corretor', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID }))
			await repository.save(Cliente.create({ cpf: CPF_B }))

			const encontrados = await repository.findMany({ tipo: 'CARTEIRA', corretorId: CORRETOR_ID })

			expect(encontrados).toHaveLength(1)
			expect(encontrados[0]?.cpf.value).toBe(CPF_A)
		})
	})
})

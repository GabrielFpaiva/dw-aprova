import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { CORRETOR_ID, PAGINA_INTEIRA, semearCorretores, TABELAS, TestBed } from '@test/support'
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
		expect(await repository.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
	})

	it('preserva a carteira na ida e na volta', async () => {
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await repository.save(cliente)

		expect((await repository.findById(cliente.id.value))?.corretorId?.value).toBe(CORRETOR_ID)
	})

	describe('paginação', () => {
		const CPFS = ['52998224725', '15350946056', '11144477735', '12345678909']

		/**
		 * Um por vez, e não em lote: `created_at` é `now()`, que numa transação só devolve o
		 * mesmo instante para todas as linhas — e aí o teste de ordem mediria o desempate,
		 * não a data.
		 */
		async function semearQuatro(): Promise<string[]> {
			const ids: string[] = []
			for (const cpf of CPFS) {
				const cliente = Cliente.create({ cpf })
				await repository.save(cliente)
				ids.push(cliente.id.value)
			}
			return ids
		}

		it('corta no limite pedido', async () => {
			await semearQuatro()

			expect(await repository.findMany({ tipo: 'TODOS' }, { limite: 2, offset: 0 })).toHaveLength(2)
		})

		it('devolve o mais novo primeiro', async () => {
			const ids = await semearQuatro()

			const [primeiro] = await repository.findMany({ tipo: 'TODOS' }, { limite: 1, offset: 0 })

			expect(primeiro?.id.value).toBe(ids[ids.length - 1] as string)
		})

		/** Página que repete ou pula é o modo silencioso de a listagem mentir para o Hub. */
		it('não repete nem pula ninguém entre as páginas', async () => {
			await semearQuatro()

			const primeira = await repository.findMany({ tipo: 'TODOS' }, { limite: 2, offset: 0 })
			const segunda = await repository.findMany({ tipo: 'TODOS' }, { limite: 2, offset: 2 })
			const vistos = [...primeira, ...segunda].map(cliente => cliente.id.value)

			expect(new Set(vistos).size).toBe(4)
		})

		it('devolve vazio depois do fim', async () => {
			await semearQuatro()

			expect(await repository.findMany({ tipo: 'TODOS' }, { limite: 2, offset: 4 })).toHaveLength(0)
		})

		it('pagina dentro da carteira, não da tabela', async () => {
			for (const cpf of CPFS) {
				await repository.save(Cliente.create({ cpf, corretorId: CORRETOR_ID }))
			}
			await repository.save(Cliente.create({ cpf: '39053344705' }))

			const daCarteira = await repository.findMany(
				{ tipo: 'CARTEIRA', corretorId: CORRETOR_ID },
				{ limite: 10, offset: 0 },
			)

			expect(daCarteira).toHaveLength(4)
		})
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
			expect(await repository.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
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

			expect(await repository.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(2)
		})

		it('NENHUM devolve vazio sem nem consultar', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A }))

			expect(await repository.findMany({ tipo: 'NENHUM' }, PAGINA_INTEIRA)).toEqual([])
		})

		it('CARTEIRA devolve só quem é do corretor', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID }))
			await repository.save(Cliente.create({ cpf: CPF_B }))

			const encontrados = await repository.findMany(
				{ tipo: 'CARTEIRA', corretorId: CORRETOR_ID },
				PAGINA_INTEIRA,
			)

			expect(encontrados).toHaveLength(1)
			expect(encontrados[0]?.cpf.value).toBe(CPF_A)
		})
	})
})

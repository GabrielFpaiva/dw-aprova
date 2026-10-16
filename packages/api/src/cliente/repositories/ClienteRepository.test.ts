import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Cliente } from '@cliente/entities'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from '@cliente/objects'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente as clienteTabela, interesse, negociacao, usuario } from '@shared/db/drizzle/schema'
import {
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearContaDeAcesso,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { ClienteRepository } from './ClienteRepository'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

const CORRESPONDENTE_ID = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'
const OUTRO_CORRESPONDENTE = '7e2d3c4b-5a69-4877-8869-5b4c3d2e1f0a'
const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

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

	it('grava a correção dos dados, endereço incluído', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		await repository.save(cliente)
		cliente.corrigirDados({ nome: 'Ana Paula', endereco: 'Rua das Trincheiras, 100' })
		await repository.save(cliente)

		const lido = await repository.findById(cliente.id.value)
		expect(lido?.nome).toBe('Ana Paula')
		expect(lido?.endereco).toBe('Rua das Trincheiras, 100')
	})

	it('grava e lê a renda declarada, na criação e na troca', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		cliente.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 320000 }))
		await repository.insertOrFind(cliente)
		expect((await repository.findById(cliente.id.value))?.renda?.props()).toEqual({
			tipo: TipoRenda.FORMAL,
			valorMensalCentavos: 320000,
		})

		cliente.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.INFORMAL }))
		await repository.save(cliente)
		expect((await repository.findById(cliente.id.value))?.renda?.props()).toEqual({
			tipo: TipoRenda.INFORMAL,
			valorMensalCentavos: null,
		})
	})

	it('grava e lê o estado civil declarado, na criação e na troca (task 57)', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		await repository.save(Cliente.create({ cpf: CPF_B }))
		expect((await repository.findByCpf(CPF_B))?.estadoCivil).toBeNull()

		cliente.declararEstadoCivil(EstadoCivil.SOLTEIRO)
		await repository.insertOrFind(cliente)
		expect((await repository.findById(cliente.id.value))?.estadoCivil).toBe(EstadoCivil.SOLTEIRO)

		cliente.declararEstadoCivil(EstadoCivil.UNIAO_ESTAVEL)
		await repository.save(cliente)
		expect((await repository.findById(cliente.id.value))?.estadoCivil).toBe(EstadoCivil.UNIAO_ESTAVEL)
	})

	it('grava e lê o primeiro imóvel, na criação e na troca, e nulo para quem não respondeu (task 84)', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		await repository.save(Cliente.create({ cpf: CPF_B }))
		expect((await repository.findByCpf(CPF_B))?.primeiroImovel).toBeNull()

		cliente.declararPrimeiroImovel(true)
		await repository.insertOrFind(cliente)
		expect((await repository.findById(cliente.id.value))?.primeiroImovel).toBe(true)

		cliente.declararPrimeiroImovel(false)
		await repository.save(cliente)
		expect((await repository.findById(cliente.id.value))?.primeiroImovel).toBe(false)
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
	/**
	 * O alcance do correspondente não é carteira: é a negociação atribuída a ele. Como o
	 * `cliente` não fala com o módulo `negociacao`, a semeadura aqui grava as linhas direto —
	 * o que importa para a consulta é a tabela, não o agregado.
	 */
	describe('escopo ATRIBUIDOS', () => {
		beforeEach(async () => {
			for (const [id, nome] of [
				[CORRESPONDENTE_ID, 'Correspondente'],
				[OUTRO_CORRESPONDENTE, 'Outro Correspondente'],
			] as const) {
				await semearContaDeAcesso(id)
				await db.insert(usuario).values({
					id,
					nome,
					email: `${nome.toLowerCase().replace(/ /g, '.')}@dwimoveisjp.com.br`,
					papel: Papel.CORRESPONDENTE,
				})
			}
			await semearUnidade(UNIDADE_A, { numero: '101' })
			await semearUnidade(UNIDADE_B, { numero: '102' })
		})

		const clienteSalvo = async (cpf: string, corretorId = CORRETOR_ID) => {
			const cliente = Cliente.create({ cpf, corretorId })
			await repository.save(cliente)
			return cliente.id.value
		}

		/** Uma negociação daquele cliente, atribuída (ou não) a um correspondente. */
		const negociacaoDe = async (
			clienteId: string,
			unidadeId: string,
			correspondenteId: string | null,
			etapa: 'INICIADA' | 'CANCELADA' = 'INICIADA',
		) => {
			const [base] = await db
				.insert(interesse)
				.values({ id: randomUUID(), clienteId, unidadeId, corretorId: CORRETOR_ID })
				.returning({ id: interesse.id })

			await db.insert(negociacao).values({
				id: randomUUID(),
				clienteId,
				unidadeId,
				corretorId: CORRETOR_ID,
				interesseId: base?.id as string,
				correspondenteId,
				etapa,
				encerradaEm: etapa === 'CANCELADA' ? new Date() : null,
				acessoCorretorAte: etapa === 'CANCELADA' ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) : null,
				motivoEncerramento: etapa === 'CANCELADA' ? 'Cliente desistiu' : null,
			})
		}

		const doCorrespondente = { tipo: 'ATRIBUIDOS', correspondenteId: CORRESPONDENTE_ID } as const

		it('findMany devolve só os clientes das negociações atribuídas a ele', async () => {
			const meu = await clienteSalvo(CPF_A)
			await negociacaoDe(meu, UNIDADE_A, CORRESPONDENTE_ID)
			await negociacaoDe(await clienteSalvo(CPF_B), UNIDADE_B, OUTRO_CORRESPONDENTE)

			const encontrados = await repository.findMany(doCorrespondente, PAGINA_INTEIRA)

			expect(encontrados.map(cliente => cliente.id.value)).toEqual([meu])
		})

		it('findMany não alcança o cliente sem negociação nenhuma', async () => {
			await clienteSalvo(CPF_A)

			expect(await repository.findMany(doCorrespondente, PAGINA_INTEIRA)).toEqual([])
		})

		/** Entregue e cancelada não são atribuição viva — as mesmas duas que os índices excluem. */
		it('findMany solta o cliente quando a negociação encerra', async () => {
			const meu = await clienteSalvo(CPF_A)
			await negociacaoDe(meu, UNIDADE_A, CORRESPONDENTE_ID, 'CANCELADA')

			expect(await repository.findMany(doCorrespondente, PAGINA_INTEIRA)).toEqual([])
		})

		/** `IN` e não `JOIN`: duas negociações do mesmo cliente duplicariam a linha na página. */
		it('findMany não repete o cliente que já teve outra negociação', async () => {
			const meu = await clienteSalvo(CPF_A)
			await negociacaoDe(meu, UNIDADE_A, CORRESPONDENTE_ID, 'CANCELADA')
			await negociacaoDe(meu, UNIDADE_B, CORRESPONDENTE_ID)

			expect(await repository.findMany(doCorrespondente, PAGINA_INTEIRA)).toHaveLength(1)
		})

		it('findNoEscopo acha o cliente da negociação atribuída a ele', async () => {
			const meu = await clienteSalvo(CPF_A)
			await negociacaoDe(meu, UNIDADE_A, CORRESPONDENTE_ID)

			expect((await repository.findNoEscopo(meu, doCorrespondente))?.id.value).toBe(meu)
		})

		it('findNoEscopo não acha o cliente de outro correspondente, nem o sem atribuição', async () => {
			const alheio = await clienteSalvo(CPF_A)
			await negociacaoDe(alheio, UNIDADE_A, OUTRO_CORRESPONDENTE)
			const semDono = await clienteSalvo(CPF_B)
			await negociacaoDe(semDono, UNIDADE_B, null)

			expect(await repository.findNoEscopo(alheio, doCorrespondente)).toBeNull()
			expect(await repository.findNoEscopo(semDono, doCorrespondente)).toBeNull()
		})

		it('findNoEscopo solta o cliente quando a negociação encerra', async () => {
			const meu = await clienteSalvo(CPF_A)
			await negociacaoDe(meu, UNIDADE_A, CORRESPONDENTE_ID, 'CANCELADA')

			expect(await repository.findNoEscopo(meu, doCorrespondente)).toBeNull()
		})
	})

	describe('findNoEscopo nos outros escopos', () => {
		it('TODOS acha qualquer um, NENHUM não acha ninguém', async () => {
			const cliente = Cliente.create({ cpf: CPF_A })
			await repository.save(cliente)

			expect((await repository.findNoEscopo(cliente.id.value, { tipo: 'TODOS' }))?.cpf.value).toBe(CPF_A)
			expect(await repository.findNoEscopo(cliente.id.value, { tipo: 'NENHUM' })).toBeNull()
		})

		it('CARTEIRA acha o da própria e não o alheio', async () => {
			const meu = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
			const alheio = Cliente.create({ cpf: CPF_B, corretorId: OUTRO_CORRETOR })
			await repository.save(meu)
			await repository.save(alheio)
			const escopo = { tipo: 'CARTEIRA', corretorId: CORRETOR_ID } as const

			expect((await repository.findNoEscopo(meu.id.value, escopo))?.id.value).toBe(meu.id.value)
			expect(await repository.findNoEscopo(alheio.id.value, escopo)).toBeNull()
		})

		it('id que não existe é null mesmo para quem alcança todos', async () => {
			const inexistente = '00000000-0000-4000-8000-000000000000'

			expect(await repository.findNoEscopo(inexistente, { tipo: 'TODOS' })).toBeNull()
		})
	})

	describe('aceite dos termos do app (task 29, frente 3)', () => {
		const T1 = new Date('2026-10-16T12:00:00Z')
		const T2 = new Date('2026-10-16T12:05:00Z')
		const aceiteGravado = async (id: string) => {
			const [linha] = await db.select().from(clienteTabela).where(eq(clienteTabela.id, id))
			return { versao: linha?.termosVersao, em: linha?.termosAceitosEm }
		}

		it('grava o aceite de quem não tinha nenhum', async () => {
			const c = Cliente.create({ cpf: CPF_A })
			await repository.save(c)
			await db.transaction(tx =>
				repository.registrarAceiteDosTermos(c.id.value, { versao: '2026-10', em: T1 }, tx),
			)
			expect(await aceiteGravado(c.id.value)).toEqual({ versao: '2026-10', em: T1 })
		})

		it('dois aceites fora de ordem: fica o mais recente (review do Codex na #272)', async () => {
			const c = Cliente.create({ cpf: CPF_A })
			await repository.save(c)
			await db.transaction(tx =>
				repository.registrarAceiteDosTermos(c.id.value, { versao: '2026-10', em: T2 }, tx),
			)
			// o desafio mais velho verificado depois do mais novo não volta o aceite no tempo
			await db.transaction(tx =>
				repository.registrarAceiteDosTermos(c.id.value, { versao: '2026-09', em: T1 }, tx),
			)
			expect(await aceiteGravado(c.id.value)).toEqual({ versao: '2026-10', em: T2 })
		})
	})
})

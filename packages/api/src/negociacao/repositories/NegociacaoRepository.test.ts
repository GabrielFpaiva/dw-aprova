import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { negociacao as negociacaoTable } from '@shared/db/drizzle/schema'
import {
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCliente,
	semearEquipeCompleta,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { MockNegociacaoRepository } from './MockNegociacaoRepository'
import { NegociacaoRepository } from './NegociacaoRepository'

const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

describe('NegociacaoRepository', () => {
	let testBed: TestBed
	let repository: NegociacaoRepository
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(NegociacaoRepository)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** A FK exige o interesse antes: negociação nasce sempre de um. */
	const comInteresse = async (unidadeId: string, clienteId = CLIENTE_ID) => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)
		return interesse.id.value
	}

	const nova = async (unidadeId: string, clienteId = CLIENTE_ID, corretorId = CORRETOR_ID) =>
		Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId,
			interesseId: await comInteresse(unidadeId, clienteId),
			correspondenteId: null,
		})

	it('grava e lê pelo id', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)

		expect((await repository.findById(negociacao.id.value))?.unidadeId?.value).toBe(UNIDADE_A)
	})

	it('acha a ativa do cliente e da unidade', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)

		expect((await repository.findAtivaDoCliente(CLIENTE_ID))?.id.value).toBe(negociacao.id.value)
		expect((await repository.findAtivaDaUnidade(UNIDADE_A))?.id.value).toBe(negociacao.id.value)
	})

	it('a cancelada some das buscas por ativa, e a unidade fica livre para outra', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)
		negociacao.cancelar('cliente desistiu', 30)
		await repository.save(negociacao)

		expect(await repository.findAtivaDaUnidade(UNIDADE_A)).toBeNull()

		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const outra = await nova(UNIDADE_A, outroCliente)
		await repository.save(outra)

		expect((await repository.findAtivaDaUnidade(UNIDADE_A))?.id.value).toBe(outra.id.value)
	})

	describe('a venda (task 70)', () => {
		const ASSINADO_EM = new Date('2026-09-22T15:00:00.000Z')
		const assinada = async (comissaoPercentual: string | null, unidadeId = UNIDADE_A) => {
			const negociacao = await nova(unidadeId)
			negociacao.avancar(30)
			negociacao.assinarContrato({ vgv: '289000.5', comissaoPercentual, em: ASSINADO_EM })
			return negociacao
		}

		it('grava e lê a venda como o Mock, em texto com duas casas', async () => {
			const mock = new MockNegociacaoRepository()
			for (const [percentual, unidadeId] of [
				['5', UNIDADE_A],
				[null, UNIDADE_B],
			] as const) {
				const negociacao = await assinada(percentual, unidadeId)
				await repository.save(negociacao)
				await mock.save(negociacao)

				const doBanco = (await repository.findById(negociacao.id.value))?.venda
				expect(doBanco).toEqual({
					vgv: '289000.50',
					contratoAssinadoEm: ASSINADO_EM,
					comissaoPercentual: percentual === null ? null : '5.00',
					comissao: percentual === null ? null : '14450.03',
					vendedorId: CORRETOR_ID,
				})
				expect((await mock.findById(negociacao.id.value))?.venda).toEqual(
					doBanco as NonNullable<typeof doBanco>,
				)
				await db.delete(negociacaoTable).where(eq(negociacaoTable.id, negociacao.id.value))
			}
		})

		/** Task 31 (review da #302): o app mostra a compra entregue, e não a 19 vazia. */
		it('a última não cancelada do cliente: a entregue, mesmo com uma cancelada mais nova', async () => {
			const entregue = await assinada('5')
			await repository.save(entregue)
			entregue.avancar(30)
			await repository.save(entregue)
			expect(await repository.findAtivaDoCliente(CLIENTE_ID)).toBeNull()
			expect((await repository.findUltimaNaoCanceladaDoCliente(CLIENTE_ID))?.id.value).toBe(entregue.id.value)

			const cancelada = await nova(UNIDADE_B)
			await repository.save(cancelada)
			cancelada.cancelar('cliente desistiu', 30)
			await repository.save(cancelada)
			expect((await repository.findUltimaNaoCanceladaDoCliente(CLIENTE_ID))?.id.value).toBe(entregue.id.value)
		})

		it('só a cancelada: nenhuma', async () => {
			const cancelada = await nova(UNIDADE_A)
			await repository.save(cancelada)
			cancelada.cancelar('cliente desistiu', 30)
			await repository.save(cancelada)
			expect(await repository.findUltimaNaoCanceladaDoCliente(CLIENTE_ID)).toBeNull()
		})

		/** Task 119: o 404 do app é só de quem teve negociação e todas acabaram canceladas. */
		it('existeDoCliente: qualquer etapa conta, a cancelada e a entregue também; outro cliente, não', async () => {
			expect(await repository.existeDoCliente(CLIENTE_ID)).toBe(false)

			const cancelada = await nova(UNIDADE_A)
			await repository.save(cancelada)
			cancelada.cancelar('cliente desistiu', 30)
			await repository.save(cancelada)
			expect(await repository.existeDoCliente(CLIENTE_ID)).toBe(true)

			const outroCliente = await semearCliente(randomUUID(), '15350946056')
			expect(await repository.existeDoCliente(outroCliente)).toBe(false)

			const entregue = await assinada('5', UNIDADE_B)
			entregue.avancar(30)
			await repository.save(entregue)
			expect(await repository.existeDoCliente(CLIENTE_ID)).toBe(true)
		})

		it('existeDoCliente no Mock: o mesmo', async () => {
			const mock = new MockNegociacaoRepository()
			expect(await mock.existeDoCliente(CLIENTE_ID)).toBe(false)
			const cancelada = await nova(UNIDADE_A)
			cancelada.cancelar('cliente desistiu', 30)
			await mock.save(cancelada)
			expect(await mock.existeDoCliente(CLIENTE_ID)).toBe(true)
			expect(await mock.existeDoCliente(randomUUID())).toBe(false)
		})

		it('o Mock faz o mesmo: a entregue fica, a cancelada não', async () => {
			const mock = new MockNegociacaoRepository()
			const entregue = await assinada('5')
			entregue.avancar(30)
			await mock.save(entregue)
			const cancelada = await nova(UNIDADE_B)
			cancelada.cancelar('cliente desistiu', 30)
			await mock.save(cancelada)
			expect((await mock.findUltimaNaoCanceladaDoCliente(CLIENTE_ID))?.id.value).toBe(entregue.id.value)
		})

		it('a venda sobrevive à entrega', async () => {
			const negociacao = await assinada('5')
			await repository.save(negociacao)
			negociacao.avancar(30)
			await repository.save(negociacao)

			expect((await repository.findById(negociacao.id.value))?.venda?.vgv).toBe('289000.50')
		})

		/**
		 * Task 73: a transferência de carteira muda o `corretor_id` direto no banco (`CarteiraDoCorretor`),
		 * e a regravação seguinte da negociação, pelo novo corretor, não leva a venda junto.
		 */
		it('o vendedor fica depois que a negociação muda de corretor e é gravada de novo', async () => {
			const negociacao = await assinada('5')
			await repository.save(negociacao)
			await db
				.update(negociacaoTable)
				.set({ corretorId: OUTRO_CORRETOR })
				.where(eq(negociacaoTable.id, negociacao.id.value))
			const transferida = (await repository.findById(negociacao.id.value)) as Negociacao
			transferida.avancar(30)
			await repository.save(transferida)

			const lida = await repository.findById(negociacao.id.value)
			expect(lida?.corretorId.value).toBe(OUTRO_CORRETOR)
			expect(lida?.venda?.vendedorId).toBe(CORRETOR_ID)
		})

		it('o banco recusa a venda pela metade, fora do contrato e com percentual fora de 0–100', async () => {
			const negociacao = await nova(UNIDADE_A)
			await repository.save(negociacao)
			const id = negociacao.id.value
			for (const valores of [
				{ vgv: '100.00' },
				{ contratoAssinadoEm: ASSINADO_EM, vgv: '100.00', comissaoPercentual: '5.00' },
				{ contratoAssinadoEm: ASSINADO_EM, vgv: '100.00', comissao: '5.00' },
				{ etapa: 'CONTRATO_ASSINADO' as const, contratoAssinadoEm: ASSINADO_EM, vgv: '0' },
				{
					etapa: 'CONTRATO_ASSINADO' as const,
					contratoAssinadoEm: ASSINADO_EM,
					vgv: '100.00',
					comissaoPercentual: '100.01',
					comissao: '100.01',
				},
				{ contratoAssinadoEm: ASSINADO_EM, vgv: '100.00' },
			]) {
				const falhou = await db
					.update(negociacaoTable)
					.set(valores)
					.where(eq(negociacaoTable.id, id))
					.then(() => false)
					.catch(() => true)
				expect(falhou).toBe(true)
			}
		})
	})

	it('a troca de unidade sobrevive à regravação', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)
		negociacao.trocarUnidade(UNIDADE_B)
		await repository.save(negociacao)

		expect((await repository.findById(negociacao.id.value))?.unidadeId?.value).toBe(UNIDADE_B)
	})

	it('o corretor só enxerga as suas', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		await repository.save(await nova(UNIDADE_A, CLIENTE_ID, CORRETOR_ID))
		await repository.save(await nova(UNIDADE_B, outroCliente, OUTRO_CORRETOR))

		const doCorretor = await repository.findMany(
			{ tipo: 'DO_CORRETOR', corretorId: CORRETOR_ID },
			PAGINA_INTEIRA,
		)

		expect(doCorretor).toHaveLength(1)
		expect(doCorretor[0]?.corretorId.value).toBe(CORRETOR_ID)
	})

	/**
	 * Um por vez, e não em lote: `created_at` é `now()`, que numa transação só devolve o
	 * mesmo instante para todas as linhas — e aí o teste mediria o desempate por `id`, não
	 * a data. Ver o mesmo teste em `InteresseRepository.test.ts`.
	 */
	it('devolve a mais nova primeiro, dentro do corretor', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const a = await nova(UNIDADE_A, CLIENTE_ID, CORRETOR_ID)
		await repository.save(a)
		const b = await nova(UNIDADE_B, outroCliente, CORRETOR_ID)
		await repository.save(b)

		const pagina = await repository.findMany({ tipo: 'DO_CORRETOR', corretorId: CORRETOR_ID }, PAGINA_INTEIRA)

		expect(pagina.map(negociacao => negociacao.id.value)).toEqual([b.id.value, a.id.value])
	})

	it('quem não alcança nenhuma não consulta o banco', async () => {
		await repository.save(await nova(UNIDADE_A))

		expect(await repository.findMany({ tipo: 'NENHUMA' }, PAGINA_INTEIRA)).toEqual([])
	})

	/**
	 * A garantia que `AvancarEtapa`, `AprovarSolicitacao` e `AbrirProcessoCaixa` compram: a
	 * segunda transação a mexer na mesma negociação espera a primeira commitar, em vez de
	 * decidir em cima de uma etapa que já mudou e regravar por cima.
	 */
	it('findByIdTravada segura a linha até o fim da transação', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)

		let concorrenteTerminou = false
		let concorrente: Promise<unknown> = Promise.resolve()

		await db.transaction(async tx => {
			expect((await repository.findByIdTravada(negociacao.id.value, tx))?.id.value).toBe(negociacao.id.value)

			concorrente = db
				.update(negociacaoTable)
				.set({ etapa: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO })
				.where(eq(negociacaoTable.id, negociacao.id.value))
				.then(() => {
					concorrenteTerminou = true
				})

			await Bun.sleep(200)
			expect(concorrenteTerminou).toBe(false)
		})

		await concorrente
		expect(concorrenteTerminou).toBe(true)
	})

	it('findByIdTravada devolve null para id que não existe', async () => {
		await db.transaction(async tx => {
			expect(await repository.findByIdTravada(randomUUID(), tx)).toBeNull()
		})
	})

	/**
	 * `findIdsDoCorretor` existe para `ListarDevolvidosDoCorretor` não truncar a fila de um
	 * corretor com muita história — por isso sem paginação e sem filtro de etapa: aberta e
	 * encerrada contam as duas, porque um documento devolvido de uma negociação já encerrada
	 * continua sendo tarefa do corretor.
	 */
	it('lista todos os ids do corretor, aberta e encerrada, sem paginação', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const aberta = await nova(UNIDADE_A, CLIENTE_ID, CORRETOR_ID)
		await repository.save(aberta)

		const encerrada = await nova(UNIDADE_B, outroCliente, CORRETOR_ID)
		await repository.save(encerrada)
		encerrada.cancelar('cliente desistiu', 30)
		await repository.save(encerrada)

		// Unidade livre de novo depois do cancelamento — usada aqui pela negociação de outro corretor.
		const terceiroCliente = await semearCliente(randomUUID(), '11144477735')
		await repository.save(await nova(UNIDADE_B, terceiroCliente, OUTRO_CORRETOR))

		const ids = await repository.findIdsDoCorretor(CORRETOR_ID)

		expect(ids.sort()).toEqual([aberta.id.value, encerrada.id.value].sort())
	})

	/**
	 * O ramo do onboarding das filas de documento (fase 1B): o documento sem negociação entra pelo
	 * cliente, e o cliente conta só enquanto a negociação dele com aquela pessoa está ativa — o mesmo
	 * recorte de `EscopoDeClientes` (`ATRIBUIDOS`).
	 */
	it('lista os clientes com negociação ativa do corretor e do correspondente, e não os da encerrada', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')

		const ativa = Negociacao.criar({
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: await comInteresse(UNIDADE_A),
			correspondenteId: CORRESPONDENTE_ID,
		})
		await repository.save(ativa)

		const encerrada = Negociacao.criar({
			clienteId: outroCliente,
			unidadeId: UNIDADE_B,
			corretorId: CORRETOR_ID,
			interesseId: await comInteresse(UNIDADE_B, outroCliente),
			correspondenteId: CORRESPONDENTE_ID,
		})
		await repository.save(encerrada)
		encerrada.cancelar('cliente desistiu', 30)
		await repository.save(encerrada)

		expect(
			await repository.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRETOR', corretorId: CORRETOR_ID }),
		).toEqual([CLIENTE_ID])
		expect(
			await repository.findClienteIdsComNegociacaoAtiva({
				tipo: 'DO_CORRESPONDENTE',
				correspondenteId: CORRESPONDENTE_ID,
			}),
		).toEqual([CLIENTE_ID])
		expect(
			await repository.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRETOR', corretorId: OUTRO_CORRETOR }),
		).toEqual([])
	})
})

/**
 * O mesmo contrato de `findIdsDoCorretor`, agora contra o `MockNegociacaoRepository` — sem
 * banco, sem `TestBed`. O mock que nunca prova o próprio contrato é ficção: um usecase
 * passaria no teste de mock sem nunca exercitar a mesma regra que o Drizzle acima prova
 * contra o Postgres de verdade, e as duas implementações podiam divergir sem que nada
 * denunciasse.
 */
describe('MockNegociacaoRepository · findIdsDoCorretor', () => {
	const criar = (corretorId: string, encerrar = false) => {
		const negociacao = Negociacao.criar({
			clienteId: randomUUID(),
			unidadeId: randomUUID(),
			corretorId,
			interesseId: randomUUID(),
			correspondenteId: null,
		})
		if (encerrar) negociacao.cancelar('cliente desistiu', 30)
		return negociacao
	}

	it('lista todos os ids do corretor, aberta e encerrada, sem paginação', async () => {
		const repo = new MockNegociacaoRepository()
		const aberta = criar(CORRETOR_ID)
		const encerrada = criar(CORRETOR_ID, true)
		await repo.save(aberta)
		await repo.save(encerrada)
		await repo.save(criar(OUTRO_CORRETOR))

		const ids = await repo.findIdsDoCorretor(CORRETOR_ID)

		expect(ids.sort()).toEqual([aberta.id.value, encerrada.id.value].sort())
	})

	it('corretor sem negociação nenhuma recebe lista vazia', async () => {
		const repo = new MockNegociacaoRepository()

		expect(await repo.findIdsDoCorretor(CORRETOR_ID)).toEqual([])
	})
})

describe('MockNegociacaoRepository · findClienteIdsComNegociacaoAtiva', () => {
	it('conta só a ativa, pelo corretor ou pelo correspondente', async () => {
		const repo = new MockNegociacaoRepository()
		const cliente = randomUUID()
		const ativa = Negociacao.criar({
			clienteId: cliente,
			unidadeId: randomUUID(),
			corretorId: CORRETOR_ID,
			interesseId: randomUUID(),
			correspondenteId: CORRESPONDENTE_ID,
		})
		const encerrada = Negociacao.criar({
			clienteId: randomUUID(),
			unidadeId: randomUUID(),
			corretorId: CORRETOR_ID,
			interesseId: randomUUID(),
			correspondenteId: CORRESPONDENTE_ID,
		})
		encerrada.cancelar('cliente desistiu', 30)
		await repo.save(ativa)
		await repo.save(encerrada)

		expect(
			await repo.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRETOR', corretorId: CORRETOR_ID }),
		).toEqual([cliente])
		expect(
			await repo.findClienteIdsComNegociacaoAtiva({
				tipo: 'DO_CORRESPONDENTE',
				correspondenteId: CORRESPONDENTE_ID,
			}),
		).toEqual([cliente])
	})
})

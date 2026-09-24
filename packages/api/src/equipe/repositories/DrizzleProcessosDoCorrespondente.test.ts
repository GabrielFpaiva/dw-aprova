import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { ProcessosDoCorrespondente } from '@equipe/repositories'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRETOR_ID,
	semearCliente,
	semearContaDeAcesso,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'

const CORRESPONDENTE_A = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'
const CORRESPONDENTE_B = '7e2d3c4b-5a69-4877-8869-5b4c3d2e1f0a'

describe('DrizzleProcessosDoCorrespondente', () => {
	let testBed: TestBed
	let processos: ProcessosDoCorrespondente
	let negociacoes: NegociacaoRepository
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [EQUIPE_REGISTRY, NEGOCIACAO_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		processos = testBed.resolve(ProcessosDoCorrespondente)
		negociacoes = testBed.resolve(NegociacaoRepository)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()

		for (const [id, nome] of [
			[CORRESPONDENTE_A, 'Correspondente A'],
			[CORRESPONDENTE_B, 'Correspondente B'],
		] as const) {
			await semearContaDeAcesso(id)
			await db.insert(usuario).values({
				id,
				nome,
				email: `${nome.toLowerCase().replace(/ /g, '.')}@dwimoveisjp.com.br`,
				papel: Papel.CORRESPONDENTE,
			})
		}
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Uma negociação de verdade, com o interesse e a unidade que as FKs exigem. */
	const negociacaoDe = async (correspondenteId: string | null, numero: string) => {
		const clienteId = await semearCliente(randomUUID(), gerarCpf())
		const unidadeId = await semearUnidade(randomUUID(), { numero })
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacao = Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId,
		})
		await negociacoes.save(negociacao)
		return negociacao
	}

	/**
	 * CPFs válidos e distintos, porque `cliente.cpf` é único e o value object valida o dígito
	 * verificador. Os quatro abaixo bastam para os cenários deste arquivo.
	 */
	const CPFS = ['52998224725', '15350946056', '11144477735', '01234567890']
	let usados = 0
	const gerarCpf = () => {
		const cpf = CPFS[usados % CPFS.length] as string
		usados += 1
		return cpf
	}

	it('conta só as negociações ativas de cada correspondente', async () => {
		await negociacaoDe(CORRESPONDENTE_A, '101')
		const encerrada = await negociacaoDe(CORRESPONDENTE_A, '102')
		encerrada.cancelar('cliente desistiu', 30)
		await negociacoes.save(encerrada)
		await negociacaoDe(CORRESPONDENTE_B, '103')

		const carga = await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_A, CORRESPONDENTE_B])

		expect(carga.get(CORRESPONDENTE_A)).toBe(1)
		expect(carga.get(CORRESPONDENTE_B)).toBe(1)
	})

	it('devolve zero para quem não tem nenhuma, e não omite a chave', async () => {
		const carga = await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_A])

		expect(carga.get(CORRESPONDENTE_A)).toBe(0)
	})

	it('transfere o lote e informa de quem era, inclusive das sem dono', async () => {
		const comDono = await negociacaoDe(CORRESPONDENTE_A, '101')
		const semDono = await negociacaoDe(null, '102')

		const movimentos = await processos.transferir([comDono.id.value, semDono.id.value], CORRESPONDENTE_B)

		expect(movimentos).toEqual(
			expect.arrayContaining([
				{ processoId: comDono.id.value, origemId: CORRESPONDENTE_A },
				{ processoId: semDono.id.value, origemId: null },
			]),
		)
		expect((await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_B])).get(CORRESPONDENTE_B)).toBe(2)
	})

	/**
	 * A prova que faltava em 09/09: contra o mock, "atômico" era só a ordem em que o `Map`
	 * era escrito. Aqui é o Postgres que garante.
	 */
	it('id inexistente no meio do lote não move nenhuma', async () => {
		const boa = await negociacaoDe(CORRESPONDENTE_A, '101')

		const { error } = await tryCatchAsync(() =>
			processos.transferir([boa.id.value, randomUUID()], CORRESPONDENTE_B),
		)

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
		expect((await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_A])).get(CORRESPONDENTE_A)).toBe(1)
		expect((await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_B])).get(CORRESPONDENTE_B)).toBe(0)
	})

	it('negociação encerrada não se redistribui', async () => {
		const encerrada = await negociacaoDe(CORRESPONDENTE_A, '101')
		encerrada.cancelar('cliente desistiu', 30)
		await negociacoes.save(encerrada)

		const { error } = await tryCatchAsync(() => processos.transferir([encerrada.id.value], CORRESPONDENTE_B))

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
	})
})

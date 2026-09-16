import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { MockProcessosDoCorrespondente } from './MockProcessosDoCorrespondente'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('MockProcessosDoCorrespondente', () => {
	it('conta só os abertos', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A)
		processos.semear('p2', A)
		processos.semear('p3', A, false)
		processos.semear('p4', B)

		const carga = await processos.contarAbertosPorCorrespondente([A, B])

		expect(carga.get(A)).toBe(2)
		expect(carga.get(B)).toBe(1)
	})

	it('devolve zero para quem não tem processo, e não omite a chave', async () => {
		const processos = new MockProcessosDoCorrespondente()

		expect((await processos.contarAbertosPorCorrespondente([A])).get(A)).toBe(0)
	})

	it('transfere e informa de quem era', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A)
		processos.semear('p2', null)

		const movimentos = await processos.transferir(['p1', 'p2'], B)

		expect(movimentos).toEqual([
			{ processoId: 'p1', origemId: A },
			{ processoId: 'p2', origemId: null },
		])
		expect((await processos.contarAbertosPorCorrespondente([B])).get(B)).toBe(2)
	})

	it('processo inexistente no meio do lote não move nenhum', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A)

		const { error } = await tryCatchAsync(() => processos.transferir(['p1', 'inexistente'], B))

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
		expect((await processos.contarAbertosPorCorrespondente([A])).get(A)).toBe(1)
		expect((await processos.contarAbertosPorCorrespondente([B])).get(B)).toBe(0)
	})

	it('processo já encerrado não se redistribui', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A, false)

		const { error } = await tryCatchAsync(() => processos.transferir(['p1'], B))

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
	})
})

/**
 * O `DrizzleProcessosDoCorrespondente` tinha um describe aqui que provava a carga zero de
 * propósito — verdade só enquanto nenhuma tabela de processo existia. Com `negociacao`
 * fazendo esse papel, o comportamento real (e o caso de erro contra um id que não é UUID
 * válido, que essa dupla nunca cobriu) está em `DrizzleProcessosDoCorrespondente.test.ts`.
 */

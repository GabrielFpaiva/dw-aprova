import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Anotacao } from '@anotacao/entities'
import { INSTANCE_REGISTRY } from '@anotacao/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { anotacaoDaNegociacao } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { AnotacaoRepository } from './AnotacaoRepository'
import { MockAnotacaoRepository } from './MockAnotacaoRepository'

/** O Drizzle pendura o erro do Postgres em `cause`; sem percorrer, um erro de FK passaria por CHECK. */
function constraintViolada(erro: unknown): string | null {
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const { constraint, cause } = atual as { constraint?: unknown; cause?: unknown }
		if (typeof constraint === 'string') return constraint
		if (cause === atual) break
		atual = cause
	}
	return null
}

const anotar = (negociacaoId: string, texto: string, em: Date, autorPapel = Papel.CORRETOR) =>
	Anotacao.criar(
		{
			negociacaoId,
			texto,
			autorId: autorPapel === Papel.CORRETOR ? CORRETOR_ID : CORRESPONDENTE_ID,
			autorPapel,
		},
		em,
	)

describe('AnotacaoRepository', () => {
	let testBed: TestBed
	let drizzle: AnotacaoRepository
	let negociacaoId: string
	let outraNegociacaoId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		drizzle = testBed.resolve(AnotacaoRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		const emp = await criarEmpreendimento()
		const cliente = await criarCliente({ corretorId: CORRETOR_ID })
		const outro = await criarCliente({ corretorId: CORRETOR_ID })
		negociacaoId = (
			await criarNegociacao({
				clienteId: cliente.id,
				unidadeId: (await criarUnidade(emp.id)).id,
				corretorId: CORRETOR_ID,
				correspondenteId: CORRESPONDENTE_ID,
			})
		).id
		outraNegociacaoId = (
			await criarNegociacao({
				clienteId: outro.id,
				unidadeId: (await criarUnidade(emp.id)).id,
				corretorId: CORRETOR_ID,
			})
		).id
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	for (const [nome, repositorio] of [
		['Drizzle', () => drizzle],
		['Mock', () => new MockAnotacaoRepository()],
	] as const) {
		it(`${nome}: devolve as da negociação, pela ordem em que foram escritas`, async () => {
			const repo = repositorio()
			const segunda = anotar(
				negociacaoId,
				'Cliente vai ao cartório na sexta',
				new Date('2026-09-29T10:00:00Z'),
			)
			const primeira = anotar(
				negociacaoId,
				'Aguardando o 13º para a entrada',
				new Date('2026-09-28T10:00:00Z'),
				Papel.CORRESPONDENTE,
			)
			await repo.save(segunda)
			await repo.save(primeira)
			await repo.save(anotar(outraNegociacaoId, 'De outra negociação', new Date('2026-09-28T09:00:00Z')))

			const lidas = await repo.daNegociacao(negociacaoId)

			expect(lidas.map(a => [a.texto, a.autorPapel, a.em.toISOString()])).toEqual([
				['Aguardando o 13º para a entrada', Papel.CORRESPONDENTE, '2026-09-28T10:00:00.000Z'],
				['Cliente vai ao cartório na sexta', Papel.CORRETOR, '2026-09-29T10:00:00.000Z'],
			])
		})
	}

	describe('CHECKs da tabela, para quem gravar por fora da entidade', () => {
		const inserir = (valores: Partial<typeof anotacaoDaNegociacao.$inferInsert>) =>
			tryCatchAsync(() =>
				db.insert(anotacaoDaNegociacao).values({
					id: randomUUID(),
					negociacaoId,
					texto: 'Texto válido',
					autorId: CORRETOR_ID,
					autorPapel: 'CORRETOR',
					...valores,
				}),
			)

		it('aceita a linha que a entidade gravaria', async () => {
			expect((await inserir({})).error).toBeNull()
		})

		/** O `char_length` conta pontos de código, como a entidade e o zod (review da #179). */
		it('aceita 140 emojis e recusa 141', async () => {
			expect((await inserir({ texto: '👍'.repeat(140) })).error).toBeNull()
			// 141 cai antes, no `varchar(140)`, que também conta pontos de código
			expect((await inserir({ texto: '👍'.repeat(141) })).error).not.toBeNull()
		})

		it('recusa texto curto demais ou com espaço nas pontas', async () => {
			expect(constraintViolada((await inserir({ texto: 'a' })).error)).toBe('anotacao_da_negociacao_texto')
			expect(constraintViolada((await inserir({ texto: ' com espaço' })).error)).toBe(
				'anotacao_da_negociacao_texto',
			)
		})

		it('recusa papel que não anota', async () => {
			expect(constraintViolada((await inserir({ autorPapel: 'GERENTE' })).error)).toBe(
				'anotacao_da_negociacao_papel',
			)
		})
	})
})

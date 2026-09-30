import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Financeiro } from '@financeiro/entities'
import { EtapaFinanceiro, FormaDePagamento } from '@financeiro/enums'
import { INSTANCE_REGISTRY } from '@financeiro/registry'
import { db } from '@shared/db/drizzle'
import { financeiro as tabela } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarProcessoCompleto,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { FinanceiroRepository } from './FinanceiroRepository'
import { MockFinanceiroRepository } from './MockFinanceiroRepository'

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

const DIA = new Date('2026-10-20T15:00:00.000Z')

describe('FinanceiroRepository', () => {
	let bed: TestBed
	let drizzle: FinanceiroRepository
	let negociacaoId: string
	let processoId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		drizzle = bed.resolve(FinanceiroRepository)
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const { n, p } = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			processo: { etapa: 'CONFORME', encerradoEm: new Date() },
		})
		negociacaoId = n.id
		processoId = p.id
	})
	afterAll(() => bed.destroy())

	for (const [nome, repositorio] of [
		['Drizzle', () => drizzle],
		['Mock', () => new MockFinanceiroRepository()],
	] as const) {
		describe(nome, () => {
			it('grava e relê o registro em cada etapa, igual ao que saiu', async () => {
				const repo = repositorio()
				const f = Financeiro.abrir({ negociacaoId, processoId }, DIA)
				await repo.salvar(f)
				expect((await repo.daNegociacao(negociacaoId))?.toProps()).toEqual(f.toProps())

				f.registrarPagamentoDaPrefeitura('2026-10-01', DIA)
				f.registrarNota({ numero: '457', emitidaEm: '2026-10-05', valor: '4500' }, DIA)
				f.registrarPagamento({ pagoEm: '2026-10-15', valor: '4500', forma: FormaDePagamento.PIX }, DIA)
				f.encerrar(DIA)
				await repo.salvar(f)

				const relido = await repo.daNegociacao(negociacaoId)
				expect(relido?.etapa).toBe(EtapaFinanceiro.ENCERRADO)
				expect(relido?.toProps()).toEqual(f.toProps())
			})

			it('um por negociação', async () => {
				const repo = repositorio()
				await repo.salvar(Financeiro.abrir({ negociacaoId, processoId }))

				const { error } = await tryCatchAsync(() =>
					repo.salvar(Financeiro.abrir({ negociacaoId, processoId })),
				)

				expect(error).toBeDefined()
				if (nome === 'Drizzle') expect(constraintViolada(error)).toBe('financeiro_negociacao_unico')
			})

			it('negociação sem financeiro não tem registro', async () => {
				expect(await repositorio().daNegociacao(negociacaoId)).toBeNull()
			})
		})
	}

	describe('os CHECKs repetem a entidade para quem grava por fora dela', () => {
		const base = () => ({
			id: crypto.randomUUID(),
			negociacaoId,
			processoId,
			etapa: 'AGUARDANDO_PREFEITURA' as const,
		})
		const violada = async (linha: typeof tabela.$inferInsert) =>
			constraintViolada((await tryCatchAsync(() => db.insert(tabela).values(linha))).error)

		it('cada etapa com o que registrou, e nada do que ainda não aconteceu', async () => {
			expect(await violada({ ...base(), etapa: 'PREFEITURA_PAGOU' })).toBe('financeiro_prefeitura_check')
			expect(await violada({ ...base(), prefeituraPagouEm: '2026-10-01' })).toBe(
				'financeiro_prefeitura_check',
			)
			expect(
				await violada({ ...base(), etapa: 'NOTA_EMITIDA', prefeituraPagouEm: '2026-10-01', notaNumero: '1' }),
			).toBe('financeiro_nota_check')
			expect(
				await violada({
					...base(),
					etapa: 'PAGAMENTO_EFETUADO',
					prefeituraPagouEm: '2026-10-01',
					notaNumero: '1',
					notaEmitidaEm: '2026-10-02',
					notaValor: '10',
					pagamentoEm: '2026-10-03',
					pagamentoValor: '10',
				}),
			).toBe('financeiro_pagamento_check')
			expect(await violada({ ...base(), encerradoEm: new Date() })).toBe('financeiro_encerramento_check')
		})

		it('valor positivo e número da nota aparado', async () => {
			const comNota = {
				...base(),
				etapa: 'NOTA_EMITIDA' as const,
				prefeituraPagouEm: '2026-10-01',
				notaEmitidaEm: '2026-10-02',
			}
			expect(await violada({ ...comNota, notaNumero: '1', notaValor: '0' })).toBe('financeiro_nota_check')
			expect(await violada({ ...comNota, notaNumero: ' 1', notaValor: '10' })).toBe('financeiro_nota_check')
			expect(await violada({ ...comNota, notaNumero: '1', notaValor: '10' })).toBeNull()
			expect(
				(await db.select().from(tabela).where(eq(tabela.negociacaoId, negociacaoId)))[0]?.notaValor,
			).toBe('10.00')
		})
	})
})

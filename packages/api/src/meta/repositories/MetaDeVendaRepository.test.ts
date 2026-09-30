import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { MetaDeVenda } from '@meta/entities'
import { Mes } from '@meta/objects'
import { INSTANCE_REGISTRY } from '@meta/registry'
import { db } from '@shared/db/drizzle'
import { metaDeVenda } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, CORRETOR_ID, OUTRO_CORRETOR, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { MetaDeVendaRepository } from './MetaDeVendaRepository'
import { MockMetaDeVendaRepository } from './MockMetaDeVendaRepository'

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

const AGORA = new Date('2026-09-30T15:00:00-03:00')
const SETEMBRO = Mes.de('2026-09')
const OUTUBRO = Mes.de('2026-10')

const meta = (corretorId: string, mes: Mes, quantidade: number) =>
	MetaDeVenda.definir({ corretorId, mes, quantidade, por: ADMIN_ID }, AGORA)

const lida = (m: MetaDeVenda | null) =>
	m && {
		corretorId: m.corretorId.value,
		mes: m.mes.texto,
		quantidade: m.quantidade,
		por: m.definidaPor.value,
	}

describe('MetaDeVendaRepository', () => {
	let testBed: TestBed
	let drizzle: MetaDeVendaRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		drizzle = testBed.resolve(MetaDeVendaRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	for (const [nome, repositorio] of [
		['Drizzle', () => drizzle],
		['Mock', () => new MockMetaDeVendaRepository()],
	] as const) {
		it(`${nome}: acha a meta pelo corretor e pelo mês, e só ela`, async () => {
			const repo = repositorio()
			await repo.inserir(meta(CORRETOR_ID, SETEMBRO, 4))
			await repo.inserir(meta(CORRETOR_ID, OUTUBRO, 6))
			await repo.inserir(meta(OUTRO_CORRETOR, SETEMBRO, 2))

			expect(lida(await repo.doCorretorNoMes(CORRETOR_ID, SETEMBRO))).toEqual({
				corretorId: CORRETOR_ID,
				mes: '2026-09',
				quantidade: 4,
				por: ADMIN_ID,
			})
			expect(await repo.doCorretorNoMes(CORRETOR_ID, Mes.de('2026-11'))).toBeNull()
		})

		it(`${nome}: a segunda meta do mesmo corretor e mês não entra (inserir devolve false)`, async () => {
			const repo = repositorio()
			const primeira = await repo.inserir(meta(CORRETOR_ID, SETEMBRO, 4))
			const segunda = await repo.inserir(meta(CORRETOR_ID, SETEMBRO, 9))

			expect([primeira, segunda]).toEqual([true, false])
			expect((await repo.doCorretorNoMes(CORRETOR_ID, SETEMBRO))?.quantidade).toBe(4)
		})

		it(`${nome}: atualizar grava a quantidade nova; remover apaga`, async () => {
			const repo = repositorio()
			const m = meta(CORRETOR_ID, SETEMBRO, 4)
			await repo.inserir(m)

			m.alterar(7, ADMIN_ID, AGORA)
			await repo.atualizar(m)
			expect((await repo.doCorretorNoMes(CORRETOR_ID, SETEMBRO))?.quantidade).toBe(7)

			await repo.remover(m)
			expect(await repo.doCorretorNoMes(CORRETOR_ID, SETEMBRO)).toBeNull()
		})
	}

	describe('CHECKs da tabela, para quem gravar por fora da entidade', () => {
		const inserir = (valores: Partial<typeof metaDeVenda.$inferInsert>) =>
			tryCatchAsync(() =>
				db.insert(metaDeVenda).values({
					id: randomUUID(),
					corretorId: CORRETOR_ID,
					mes: '2026-09',
					quantidade: 3,
					definidaPor: ADMIN_ID,
					...valores,
				}),
			)

		it('aceita a linha que a entidade gravaria', async () => {
			expect((await inserir({})).error).toBeNull()
		})

		it('recusa mês fora do formato', async () => {
			for (const mes of ['2026-13', '2026-00', '26-09-1', '2026/09']) {
				expect(constraintViolada((await inserir({ mes })).error)).toBe('meta_de_venda_mes')
			}
		})

		it('recusa quantidade fora de 1 a 999', async () => {
			expect(constraintViolada((await inserir({ quantidade: 0 })).error)).toBe('meta_de_venda_quantidade')
			expect(constraintViolada((await inserir({ quantidade: 1000 })).error)).toBe('meta_de_venda_quantidade')
		})

		it('uma meta por corretor e mês', async () => {
			expect((await inserir({})).error).toBeNull()
			expect(constraintViolada((await inserir({ quantidade: 5 })).error)).toBe(
				'meta_de_venda_corretor_mes_unq',
			)
		})
	})
})

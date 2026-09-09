import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { convite } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'

const pendente = (email: string, aceitoEm: Date | null = null) => ({
	id: randomUUID(),
	nome: 'Fulano',
	email,
	papel: 'CORRETOR',
	tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'),
	expiraEm: new Date(Date.now() + 60_000),
	aceitoEm,
	criadoPor: CORRETOR_ID,
})

describe('constraints de convite', () => {
	let testBed: TestBed

	beforeEach(async () => {
		testBed = await TestBed.create('integration', { registries: [], tables: TABELAS })
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('recusa dois convites pendentes para o mesmo e-mail', async () => {
		await db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br'))

		const { error } = await tryCatchAsync(() =>
			db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br')),
		)

		expect(error).not.toBeNull()
	})

	/** Reconvidar quem já entrou e saiu precisa funcionar — daí o índice ser parcial. */
	it('aceita convidar de novo quem já aceitou um convite antes', async () => {
		await db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br', new Date()))

		const { error } = await tryCatchAsync(() =>
			db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br')),
		)

		expect(error).toBeNull()
	})
})

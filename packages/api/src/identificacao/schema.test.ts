import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { createHash, randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { sessaoDoApp } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, TABELAS, truncar } from '@test/support'

const hash = (v: string) => createHash('sha256').update(v).digest('hex')

describe('schema da identificação', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCliente()
	})
	afterAll(() => truncar(TABELAS))

	it('o refresh hash é único', async () => {
		const linha = { clienteId: CLIENTE_ID, refreshHash: hash('r'), expiraEm: new Date() }
		await db.insert(sessaoDoApp).values({ id: randomUUID(), ...linha })

		const { error } = await tryCatchAsync(() => db.insert(sessaoDoApp).values({ id: randomUUID(), ...linha }))

		const causa = (error as { cause?: { code?: string; constraint?: string } }).cause
		expect(causa?.code).toBe('23505')
		expect(causa?.constraint).toBe('sessao_refresh_hash_unico')
	})

	it('outro refresh hash do mesmo cliente entra', async () => {
		const linha = { clienteId: CLIENTE_ID, expiraEm: new Date() }
		await db.insert(sessaoDoApp).values({ id: randomUUID(), refreshHash: hash('r1'), ...linha })
		const { error } = await tryCatchAsync(() =>
			db.insert(sessaoDoApp).values({ id: randomUUID(), refreshHash: hash('r2'), ...linha }),
		)
		expect(error).toBeNull()
	})
})

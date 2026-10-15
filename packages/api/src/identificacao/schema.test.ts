import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { createHash, randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { sessaoDoApp } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { semearCliente, TABELAS, truncar } from '@test/support'

const hash = (v: string) => createHash('sha256').update(v).digest('hex')

describe('schema da identificação', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCliente()
	})
	afterAll(() => truncar(TABELAS))

	it('o refresh hash é único', async () => {
		const linha = {
			clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
			refreshHash: hash('r'),
			expiraEm: new Date(),
		}
		await db.insert(sessaoDoApp).values({ id: randomUUID(), ...linha })
		const { error: erro } = await tryCatchAsync(() =>
			db.insert(sessaoDoApp).values({ id: randomUUID(), ...linha }),
		)
		expect(erro).toBeTruthy()
	})
})

import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { truncar } from '@test/support'
import { consultaSerasa } from './credito'

const linha = (extra: Partial<typeof consultaSerasa.$inferInsert> = {}) => ({
	id: crypto.randomUUID(),
	cpf: '52998224725',
	resultado: 'LIBERADO',
	consultadaEm: new Date(),
	validaAte: new Date(),
	tentativas: 1,
	...extra,
})

describe('consulta_serasa', () => {
	beforeEach(() => truncar(['consulta_serasa']))
	afterAll(() => truncar(['consulta_serasa']))

	it('aceita os três resultados', async () => {
		for (const resultado of ['LIBERADO', 'BLOQUEADO', 'FALHOU']) {
			await db.insert(consultaSerasa).values(linha({ resultado }))
		}
		expect(await db.select().from(consultaSerasa)).toHaveLength(3)
	})

	it('recusa resultado fora da lista e tentativas abaixo de 1', async () => {
		await expect(
			Promise.resolve(db.insert(consultaSerasa).values(linha({ resultado: 'TALVEZ' }))),
		).rejects.toThrow()
		await expect(
			Promise.resolve(db.insert(consultaSerasa).values(linha({ tentativas: 0 }))),
		).rejects.toThrow()
	})

	it('recusa CPF que não tem 11 dígitos', async () => {
		await expect(
			Promise.resolve(db.insert(consultaSerasa).values(linha({ cpf: '529.982.247-25' }))),
		).rejects.toThrow()
	})
})

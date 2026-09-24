import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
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
		expect(
			await erroDe(Promise.resolve(db.insert(consultaSerasa).values(linha({ resultado: 'TALVEZ' })))),
		).toBeInstanceOf(Error)
		expect(
			await erroDe(Promise.resolve(db.insert(consultaSerasa).values(linha({ tentativas: 0 })))),
		).toBeInstanceOf(Error)
	})

	it('uma FALHOU por CPF, mas qualquer número de respondidas e FALHOU de outro CPF', async () => {
		await db.insert(consultaSerasa).values(linha({ resultado: 'FALHOU' }))
		await db.insert(consultaSerasa).values(linha({ resultado: 'LIBERADO' }))
		await db.insert(consultaSerasa).values(linha({ resultado: 'LIBERADO' }))
		await db.insert(consultaSerasa).values(linha({ resultado: 'FALHOU', cpf: '11144477735' }))
		expect(
			await erroDe(Promise.resolve(db.insert(consultaSerasa).values(linha({ resultado: 'FALHOU' })))),
		).toBeInstanceOf(Error)
	})

	it('recusa valida_ate antes de consultada_em', async () => {
		const agora = new Date()
		const antesDaConsulta = new Date(agora.getTime() - 1000)
		expect(
			await erroDe(
				Promise.resolve(
					db.insert(consultaSerasa).values(linha({ consultadaEm: agora, validaAte: antesDaConsulta })),
				),
			),
		).toBeInstanceOf(Error)
	})

	it('erro só em FALHOU, e FALHOU sem erro é aceita', async () => {
		await db.insert(consultaSerasa).values(linha({ resultado: 'FALHOU', erro: 'BUREAU_INDISPONIVEL' }))
		await db.insert(consultaSerasa).values(linha({ resultado: 'FALHOU', cpf: '11144477735' }))
		expect(
			await erroDe(Promise.resolve(db.insert(consultaSerasa).values(linha({ erro: 'BUREAU_INDISPONIVEL' })))),
		).toBeInstanceOf(Error)
	})

	it('consentimento só true ou nulo', async () => {
		await db.insert(consultaSerasa).values(linha({ consentimento: true }))
		await db.insert(consultaSerasa).values(linha({ consentimento: null }))
		expect(
			await erroDe(Promise.resolve(db.insert(consultaSerasa).values(linha({ consentimento: false })))),
		).toBeInstanceOf(Error)
	})

	it('recusa CPF que não tem 11 dígitos', async () => {
		expect(
			await erroDe(Promise.resolve(db.insert(consultaSerasa).values(linha({ cpf: '529.982.247-25' })))),
		).toBeInstanceOf(Error)
	})
})

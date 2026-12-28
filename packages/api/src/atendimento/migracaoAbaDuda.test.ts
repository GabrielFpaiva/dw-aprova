import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { db } from '@shared/db/drizzle'
import { conversa, eventoAuditoria } from '@shared/db/drizzle/schema'
import { TABELAS, TestBed } from '@test/support'
import { eq, sql } from 'drizzle-orm'

/** O `UPDATE` do fim da 0088 (quem já esperava a equipe), rodado de novo no banco de teste, que já tem as colunas. */
const MIGRATION = readFileSync(
	join(import.meta.dir, '../shared/db/drizzle/migrations/0088_aba_duda.sql'),
	'utf8',
)
const migrar = () => db.execute(sql.raw(MIGRATION.slice(MIGRATION.indexOf('UPDATE "conversa"'))))

const DESDE = new Date('2026-12-26T12:00:00.123Z')
const DEPOIS = new Date('2026-12-26T15:00:00.456Z')

describe('migration 0088 · quem já esperava a equipe', () => {
	let bed: TestBed

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(() => bed.reset())
	afterAll(() => bed.destroy())

	const criar = async (
		passagens: { motivo: string; desde: Date }[],
		dados: Partial<typeof conversa.$inferInsert> = {},
	) => {
		const id = randomUUID()
		await db.insert(conversa).values({
			id,
			canal: 'INSTAGRAM',
			contato: id,
			estado: 'COM_PESSOA',
			comPessoaDesde: DESDE,
			...dados,
		})
		for (const { motivo, desde } of passagens)
			await db.insert(eventoAuditoria).values({
				id: randomUUID(),
				acao: 'responder',
				autorTipo: 'SISTEMA',
				entidade: 'conversa',
				entidadeId: id,
				dados: { passagem: { motivo, desde: desde.toISOString() } },
				em: desde,
			})
		return id
	}
	const chamadoDe = async (id: string) =>
		(
			await db
				.select({ em: conversa.chamadoEm, motivo: conversa.chamadoMotivo })
				.from(conversa)
				.where(eq(conversa.id, id))
		)[0]

	it('entra na lista com a hora da passagem e o motivo genérico', async () => {
		const pediu = await criar([{ motivo: 'pediu_pessoa', desde: DESDE }])
		const teto = await criar([{ motivo: 'teto', desde: DESDE }])
		const falhou = await criar([{ motivo: 'timeout', desde: DESDE }])
		await migrar()
		expect(await chamadoDe(pediu)).toEqual({
			em: DESDE,
			motivo: 'Pediu uma pessoa, ou a Duda não soube resolver',
		})
		expect(await chamadoDe(teto)).toEqual({ em: DESDE, motivo: 'Passou do limite de respostas da Duda' })
		expect(await chamadoDe(falhou)).toEqual({ em: DESDE, motivo: 'A Duda não conseguiu responder' })
	})

	it('vale a última passagem', async () => {
		const id = await criar(
			[
				{ motivo: 'teto', desde: DESDE },
				{ motivo: 'pediu_pessoa', desde: DEPOIS },
			],
			{ comPessoaDesde: DEPOIS },
		)
		await migrar()
		expect(await chamadoDe(id)).toEqual({
			em: DEPOIS,
			motivo: 'Pediu uma pessoa, ou a Duda não soube resolver',
		})
	})

	it('fica de fora quem a equipe já respondeu, quem voltou à Duda, quem é do chat e quem não foi passado', async () => {
		const passagem = [{ motivo: 'pediu_pessoa', desde: DESDE }]
		const fora = [
			await criar(passagem, { comPessoaDesde: DEPOIS }),
			await criar(passagem, { estado: 'QUALIFICANDO' }),
			await criar(passagem, { canal: 'APP' }),
			await criar([]),
		]
		await migrar()
		for (const id of fora) expect(await chamadoDe(id)).toEqual({ em: null, motivo: null })
	})
})

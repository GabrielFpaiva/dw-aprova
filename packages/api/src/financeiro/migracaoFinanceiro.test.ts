import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@financeiro/registry'
import { db } from '@shared/db/drizzle'
import { financeiro } from '@shared/db/drizzle/schema'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarProcesso,
	criarProcessoCompleto,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'

/**
 * O `INSERT` do fim da 0053 (o registro das conformidades de antes dela), rodado de novo por cima do
 * banco de teste, que já tem a tabela.
 */
const MIGRATION = readFileSync(
	join(import.meta.dir, '../shared/db/drizzle/migrations/0053_financeiro.sql'),
	'utf8',
)
const BACKFILL = MIGRATION.slice(MIGRATION.indexOf('INSERT INTO "financeiro"'))
const migrar = () => db.execute(sql.raw(BACKFILL))

const conforme = { etapa: 'CONFORME' as const, encerradoEm: new Date('2026-09-10T12:00:00.000Z') }
const processoCom = (processo: Parameters<typeof criarProcessoCompleto>[0]['processo']) =>
	criarProcessoCompleto({ correspondenteId: CORRESPONDENTE_ID, corretorId: CORRETOR_ID, processo })

describe('migration 0053 · financeiro das conformidades de antes', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('a negociação em conformidade ganha o registro, aguardando a prefeitura e datado da conformidade', async () => {
		const { n, p } = await processoCom(conforme)
		await processoCom({ etapa: 'EM_ANALISE' })

		await migrar()

		const linhas = await db.select().from(financeiro)
		expect(linhas).toHaveLength(1)
		expect(linhas[0]).toMatchObject({
			negociacaoId: n.id,
			processoId: p.id,
			etapa: 'AGUARDANDO_PREFEITURA',
			criadoEm: conforme.encerradoEm,
			atualizadoEm: conforme.encerradoEm,
			encerradoEm: null,
		})
	})

	it('a negociação cancelada depois da conformidade fica sem', async () => {
		const { n } = await processoCom(conforme)
		await db.execute(sql`
			update negociacao set etapa = 'CANCELADA', encerrada_em = now(), acesso_corretor_ate = now(),
				motivo_encerramento = 'Desistiu'
			where id = ${n.id}`)

		await migrar()

		expect(await db.select().from(financeiro)).toHaveLength(0)
	})

	it('com dois processos em conformidade, vale o mais recente; e reexecutar não duplica', async () => {
		const { n } = await processoCom(conforme)
		const recente = await criarProcesso({
			negociacaoId: n.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'CONFORME',
			encerradoEm: new Date('2026-09-20T12:00:00.000Z'),
		})

		await migrar()
		await migrar()

		const linhas = await db.select().from(financeiro)
		expect(linhas).toHaveLength(1)
		expect(linhas[0]?.processoId).toBe(recente.id)
	})
})

import { describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'

const indicesDe = async (tabela: string): Promise<string[]> => {
	const { rows } = await db.execute<{ indexname: string }>(
		sql`select indexname from pg_indexes where tablename = ${tabela} order by indexname`,
	)
	return rows.map(l => l.indexname)
}

// `cliente_id` era `.unique()` e ainda ganhava um `index()` à parte. O unique já cria o
// btree, então o segundo só custava escrita e espaço em toda gravação da jornada.
describe('índices de jornada', () => {
	it('não mantém índice separado para cliente_id', async () => {
		expect(await indicesDe('jornada')).not.toContain('jornada_cliente_id_idx')
	})

	it('mantém a unicidade de cliente_id, que é quem arbitra a corrida', async () => {
		expect(await indicesDe('jornada')).toContain('jornada_cliente_id_unique')
	})
})

import { describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import type { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { sql } from 'drizzle-orm'
import { DrizzleLimiteDoBucket } from './LimiteDoBucket'
import { BYTES_POR_MB } from './LimitesDocumento'

class Desfazer extends Error {}

/**
 * Roda `fn` com um `storage.buckets` de mentira, criado e desfeito na mesma transação: o Postgres de
 * teste não tem o schema do Supabase, e DDL no Postgres é transacional, então nada sobra. Onde o
 * schema já existe (Supabase local), devolve `false` sem rodar — lá o teste do Salvar da G05 cobre o
 * bucket de verdade.
 */
async function comBucketsDeMentira(ids: string[], fn: (tx: Transaction) => Promise<void>): Promise<boolean> {
	const [existe] = (
		await db.execute<{ existe: boolean }>(sql`select to_regclass('storage.buckets') is not null as existe`)
	).rows
	if (existe?.existe) return false
	try {
		await db.transaction(async tx => {
			await tx.execute(sql`create schema storage`)
			await tx.execute(
				sql`create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[])`,
			)
			for (const id of ids)
				await tx.execute(sql`insert into storage.buckets (id, name) values (${id}, ${id})`)
			await fn(tx)
			throw new Desfazer()
		})
	} catch (erro) {
		if (!(erro instanceof Desfazer)) throw erro
	}
	return true
}

const limites = async (tx: Transaction) =>
	Object.fromEntries(
		(
			await tx.execute<{ id: string; file_size_limit: string | null }>(
				sql`select id, file_size_limit from storage.buckets order by id`,
			)
		).rows.map(r => [r.id, r.file_size_limit === null ? null : Number(r.file_size_limit)]),
	)

/**
 * O limite da G05 vale também para as fotos do empreendimento (task 74): o `IniciarEnvioDaGaleria`
 * recusa acima dele, e o bucket público `empreendimentos` tem de recusar o mesmo, senão a URL
 * assinada de envio aceita qualquer tamanho até o teto (revisar-pr, "Limite técnico no lugar do
 * limite vigente").
 */
describe('DrizzleLimiteDoBucket', () => {
	it('leva o limite ao bucket de documentos e ao de fotos, na mesma transação', async () => {
		await comBucketsDeMentira(['documentos', 'empreendimentos', 'copias-titular'], async tx => {
			await new DrizzleLimiteDoBucket().aplicar(15 * BYTES_POR_MB, tx)
			expect(await limites(tx)).toEqual({
				'copias-titular': null,
				documentos: 15 * BYTES_POR_MB,
				empreendimentos: 15 * BYTES_POR_MB,
			})
		})
	})

	it('sem o bucket de fotos, falha: o limite não chegaria a quem barra o envio da foto', async () => {
		await comBucketsDeMentira(['documentos'], async tx => {
			const erro = await new DrizzleLimiteDoBucket().aplicar(15 * BYTES_POR_MB, tx).catch(e => e)
			expect((erro as BaseError).code).toBe('BUCKET_DE_FOTOS_NAO_ENCONTRADO')
		})
	})

	it('sem o bucket de documentos, falha como antes', async () => {
		await comBucketsDeMentira(['empreendimentos'], async tx => {
			const erro = await new DrizzleLimiteDoBucket().aplicar(15 * BYTES_POR_MB, tx).catch(e => e)
			expect((erro as BaseError).code).toBe('BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO')
		})
	})

	it('sem o schema storage (Postgres puro), não faz nada e não falha', async () => {
		const [existe] = (
			await db.execute<{ existe: boolean }>(sql`select to_regclass('storage.buckets') is not null as existe`)
		).rows
		if (existe?.existe) return
		await db.transaction(tx => new DrizzleLimiteDoBucket().aplicar(15 * BYTES_POR_MB, tx))
	})
})

/**
 * A migration 0047 cria o bucket público das fotos. Rodada aqui sobre o `storage.buckets` de mentira:
 * o bucket nasce público, só com PNG e JPEG (o que o `IniciarEnvioDaGaleria` aceita), e com o limite
 * vigente da G05, não com um número fixo.
 */
describe('migration 0047 · bucket empreendimentos', () => {
	const migration = () =>
		Bun.file(
			new URL('../db/drizzle/migrations/0047_bucket_das_fotos_do_empreendimento.sql', import.meta.url),
		).text()

	it('cria o bucket público com o limite da G05 e só PNG e JPEG; rodar de novo não duplica', async () => {
		const sqlDaMigration = await migration()
		await comBucketsDeMentira(['documentos'], async tx => {
			await tx.execute(sql`delete from regra_operacional`)
			await tx.execute(sql`insert into regra_operacional (id, tamanho_maximo_mb) values (1, 20)`)
			await tx.execute(sql.raw(sqlDaMigration))
			await tx.execute(sql.raw(sqlDaMigration))
			const linhas = (
				await tx.execute<{
					id: string
					public: boolean
					file_size_limit: string
					allowed_mime_types: string[]
				}>(
					sql`select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'empreendimentos'`,
				)
			).rows
			expect(linhas).toHaveLength(1)
			expect(linhas[0]?.public).toBe(true)
			expect(Number(linhas[0]?.file_size_limit)).toBe(20 * BYTES_POR_MB)
			expect(linhas[0]?.allowed_mime_types).toEqual(['image/png', 'image/jpeg'])
		})
	})

	it('sem a regra gravada, o limite é o padrão da G05 (10 MB)', async () => {
		const sqlDaMigration = await migration()
		await comBucketsDeMentira(['documentos'], async tx => {
			await tx.execute(sql`delete from regra_operacional`)
			await tx.execute(sql.raw(sqlDaMigration))
			const [linha] = (
				await tx.execute<{ file_size_limit: string }>(
					sql`select file_size_limit from storage.buckets where id = 'empreendimentos'`,
				)
			).rows
			expect(Number(linha?.file_size_limit)).toBe(10 * BYTES_POR_MB)
		})
	})

	it('no Postgres sem o schema storage, a migration passa sem fazer nada', async () => {
		const sqlDaMigration = await migration()
		const [existe] = (
			await db.execute<{ existe: boolean }>(sql`select to_regclass('storage.buckets') is not null as existe`)
		).rows
		if (existe?.existe) return
		await db.transaction(async tx => {
			await tx.execute(sql.raw(sqlDaMigration))
		})
	})
})

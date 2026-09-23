import { db } from '@shared/db/drizzle'
import { dispositivo } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, eq, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type Dispositivo, DispositivoRepository, type PlataformaDispositivo } from './DispositivoRepository'

@injectable()
export class DrizzleDispositivoRepository extends DispositivoRepository {
	/**
	 * `on conflict (token)` reaponta em vez de inserir. É o que faz o aviso de quem saiu do
	 * aparelho parar de chegar a quem entrou: o token é do aparelho, e só um cliente por vez
	 * responde por ele.
	 */
	async registrar(
		clienteId: string,
		token: string,
		plataforma: PlataformaDispositivo,
		tx?: Transaction,
	): Promise<boolean> {
		const existente = await (tx ?? db)
			.select({ id: dispositivo.id })
			.from(dispositivo)
			.where(eq(dispositivo.token, token))
			.limit(1)

		await (tx ?? db)
			.insert(dispositivo)
			.values({ clienteId, token, plataforma })
			.onConflictDoUpdate({
				target: dispositivo.token,
				set: { clienteId, plataforma, vistoEm: new Date() },
			})

		return existente.length > 0
	}

	async remover(clienteId: string, token: string, tx?: Transaction): Promise<Dispositivo | null> {
		const [row] = await (tx ?? db)
			.delete(dispositivo)
			.where(and(eq(dispositivo.clienteId, clienteId), eq(dispositivo.token, token)))
			.returning()

		return row ? { id: row.id, clienteId: row.clienteId, token: row.token, plataforma: row.plataforma } : null
	}

	async doCliente(clienteId: string, tx?: Transaction): Promise<Dispositivo[]> {
		const rows = await (tx ?? db)
			.select()
			.from(dispositivo)
			.where(eq(dispositivo.clienteId, clienteId))
			.orderBy(asc(dispositivo.registradoEm), asc(dispositivo.id))

		return rows.map(row => ({
			id: row.id,
			clienteId: row.clienteId,
			token: row.token,
			plataforma: row.plataforma,
		}))
	}

	async descartar(token: string, tx?: Transaction): Promise<void> {
		await (tx ?? db).delete(dispositivo).where(eq(dispositivo.token, token))
	}

	async podarExcedentes(clienteId: string, limite: number, tx?: Transaction): Promise<number> {
		const { rows } = await (tx ?? db).execute<{ id: string }>(sql`
			delete from dispositivo
			where id in (
				select id from dispositivo
				where cliente_id = ${clienteId}
				order by visto_em desc, id desc
				offset ${limite}
			)
			returning id
		`)

		return rows.length
	}
}

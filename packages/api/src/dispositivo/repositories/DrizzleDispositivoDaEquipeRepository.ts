import { db } from '@shared/db/drizzle'
import { dispositivoDaEquipe } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, eq, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type DispositivoDaEquipe, DispositivoDaEquipeRepository } from './DispositivoDaEquipeRepository'
import type { PlataformaDispositivo } from './DispositivoRepository'

type Linha = typeof dispositivoDaEquipe.$inferSelect

const paraDominio = (row: Linha): DispositivoDaEquipe => ({
	id: row.id,
	usuarioId: row.usuarioId,
	token: row.token,
	plataforma: row.plataforma,
})

@injectable()
export class DrizzleDispositivoDaEquipeRepository extends DispositivoDaEquipeRepository {
	/** `on conflict (token)` reaponta: o token é do aparelho, e só um usuário por vez responde por ele. */
	async registrar(
		usuarioId: string,
		token: string,
		plataforma: PlataformaDispositivo,
		tx?: Transaction,
	): Promise<boolean> {
		const existente = await (tx ?? db)
			.select({ id: dispositivoDaEquipe.id })
			.from(dispositivoDaEquipe)
			.where(eq(dispositivoDaEquipe.token, token))
			.limit(1)

		await (tx ?? db)
			.insert(dispositivoDaEquipe)
			.values({ usuarioId, token, plataforma })
			.onConflictDoUpdate({
				target: dispositivoDaEquipe.token,
				set: { usuarioId, plataforma, vistoEm: new Date() },
			})

		return existente.length > 0
	}

	async remover(usuarioId: string, token: string, tx?: Transaction): Promise<DispositivoDaEquipe | null> {
		const [row] = await (tx ?? db)
			.delete(dispositivoDaEquipe)
			.where(and(eq(dispositivoDaEquipe.usuarioId, usuarioId), eq(dispositivoDaEquipe.token, token)))
			.returning()

		return row ? paraDominio(row) : null
	}

	async doUsuario(usuarioId: string, tx?: Transaction): Promise<DispositivoDaEquipe[]> {
		const rows = await (tx ?? db)
			.select()
			.from(dispositivoDaEquipe)
			.where(eq(dispositivoDaEquipe.usuarioId, usuarioId))
			.orderBy(asc(dispositivoDaEquipe.registradoEm), asc(dispositivoDaEquipe.id))

		return rows.map(paraDominio)
	}

	async descartar(token: string, tx?: Transaction): Promise<void> {
		await (tx ?? db).delete(dispositivoDaEquipe).where(eq(dispositivoDaEquipe.token, token))
	}

	async podarExcedentes(usuarioId: string, limite: number, tx?: Transaction): Promise<number> {
		const { rows } = await (tx ?? db).execute<{ id: string }>(sql`
			delete from dispositivo_da_equipe
			where id in (
				select id from dispositivo_da_equipe
				where usuario_id = ${usuarioId}
				order by visto_em desc, id desc
				offset ${limite}
			)
			returning id
		`)

		return rows.length
	}
}

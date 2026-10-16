import { DesafioDeIdentificacao } from '@identificacao/entities'
import type { CanalDoCodigo } from '@identificacao/enums'
import { db } from '@shared/db/drizzle'
import { desafioDeIdentificacao, envioDoCodigo } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, gte, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { DesafioRepository } from './DesafioRepository'

@injectable()
export class DrizzleDesafioRepository extends DesafioRepository {
	async save(desafio: DesafioDeIdentificacao, tx?: Transaction): Promise<void> {
		const p = desafio.props()
		await (tx ?? db)
			.insert(desafioDeIdentificacao)
			.values(p)
			.onConflictDoUpdate({
				target: desafioDeIdentificacao.id,
				set: {
					destino: p.destino,
					codigoHash: p.codigoHash,
					tentativas: p.tentativas,
					envios: p.envios,
					expiraEm: p.expiraEm,
					verificadoEm: p.verificadoEm,
					enviadoEm: p.enviadoEm,
				},
			})
	}

	async findByIdForUpdate(id: string, tx: Transaction): Promise<DesafioDeIdentificacao | null> {
		const [row] = await tx
			.select()
			.from(desafioDeIdentificacao)
			.where(eq(desafioDeIdentificacao.id, id))
			.for('update')
		return row ? DesafioDeIdentificacao.restore({ ...row, canal: row.canal as CanalDoCodigo }) : null
	}

	async enviosDesde(cpfHash: string, desde: Date, tx?: Transaction): Promise<number> {
		const [row] = await (tx ?? db)
			.select({ total: sql<number>`count(*)::int` })
			.from(envioDoCodigo)
			.where(and(eq(envioDoCodigo.cpfHash, cpfHash), gte(envioDoCodigo.enviadoEm, desde)))
		return row?.total ?? 0
	}

	async registrarEnvio(desafio: DesafioDeIdentificacao, em: Date, tx: Transaction): Promise<void> {
		await tx
			.insert(envioDoCodigo)
			.values({ desafioId: desafio.id.value, cpfHash: desafio.cpfHash, enviadoEm: em })
	}

	/** Trava consultiva da transação, pela chave do CPF em hash: some sozinha no commit ou no rollback. */
	async travarEnviosDoCpf(cpfHash: string, tx: Transaction): Promise<void> {
		await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`envio-do-codigo:${cpfHash}`}, 0))`)
	}
}

import type { Mes } from '@meta/objects'
import { db } from '@shared/db/drizzle'
import { anuncioDaMeta, campanhaDeAnuncio, gastoDiario, leituraDaMeta } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { FatosDoTrafego } from '@trafego/objects'
import { gte, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import type { LeituraDaMeta } from './LeitorDeAnuncios'
import { TrafegoRepository } from './TrafegoRepository'

/** O Postgres aceita 65.535 parâmetros por comando. */
const LOTE = 1000
function* emLotes<T>(linhas: T[]): Generator<T[]> {
	for (let i = 0; i < linhas.length; i += LOTE) yield linhas.slice(i, i + LOTE)
}

@injectable()
export class DrizzleTrafegoRepository extends TrafegoRepository {
	async ultimaLeitura(): Promise<Date | null> {
		const [linha] = await db.select({ em: leituraDaMeta.em }).from(leituraDaMeta)
		return linha?.em ?? null
	}

	async guardar(leitura: LeituraDaMeta, desde: string, em: Date, tx: Transaction): Promise<void> {
		await tx.update(campanhaDeAnuncio).set({ noAr: false })
		for (const lote of emLotes(leitura.campanhas))
			await tx
				.insert(campanhaDeAnuncio)
				.values(lote)
				.onConflictDoUpdate({
					target: campanhaDeAnuncio.id,
					set: { nome: sql`excluded.nome`, noAr: sql`excluded.no_ar`, imagem: sql`excluded.imagem` },
				})
		for (const lote of emLotes(leitura.anuncios))
			await tx
				.insert(anuncioDaMeta)
				.values(lote)
				.onConflictDoUpdate({ target: anuncioDaMeta.id, set: { campanhaId: sql`excluded.campanha_id` } })
		await tx.delete(gastoDiario).where(gte(gastoDiario.dia, desde))
		for (const lote of emLotes(leitura.gastos)) await tx.insert(gastoDiario).values(lote)
		await tx
			.insert(leituraDaMeta)
			.values({ em })
			.onConflictDoUpdate({ target: leituraDaMeta.id, set: { em } })
	}

	async fatos(mes: Mes): Promise<FatosDoTrafego> {
		const { inicio, fim } = mes.intervalo()
		const noMes = (coluna: string) =>
			sql`${sql.raw(coluna)} >= ${inicio.toISOString()}::timestamptz and ${sql.raw(coluna)} < ${fim.toISOString()}::timestamptz`
		const [campanhas, anuncios, lidaEm, gastos, contatos, leads] = await Promise.all([
			db.select().from(campanhaDeAnuncio),
			db.select().from(anuncioDaMeta),
			this.ultimaLeitura(),
			db.execute<{ campanha_id: string; centavos: number }>(sql`
				select campanha_id, sum(centavos)::float8 as centavos from gasto_diario
				where dia >= ${`${mes.texto}-01`}::date and dia < ${`${mes.seguinte().texto}-01`}::date
				group by campanha_id
			`),
			db.execute<{ anuncio_id: string }>(sql`
				select anuncio_id from conversa
				where canal = 'INSTAGRAM' and anuncio_id is not null and ${noMes('created_at')}
			`),
			db.execute<{
				id: string
				cliente_id: string | null
				chegou_em: string | Date
				anuncio: string | null
				campanha: string | null
				link: string | null
				visitou: boolean
				assinou: boolean
			}>(sql`
				select l.id, l.cliente_id, l.created_at as chegou_em, l.anuncio, l.campanha, l.link,
					exists (
						select 1 from visita v
						where v.cliente_id = l.cliente_id and v.estado = 'REALIZADA' and v.inicio_em >= l.created_at
					) as visitou,
					exists (
						select 1 from negociacao n
						where n.cliente_id = l.cliente_id and n.etapa <> 'CANCELADA'
							and n.contrato_assinado_em >= l.created_at
					) as assinou
				from lead l
				where ${noMes('l.created_at')} and (l.anuncio is not null or l.campanha is not null or l.link is not null)
				order by l.created_at, l.id
			`),
		])
		return {
			catalogo: { campanhas, anuncios },
			lidaEm,
			gastos: gastos.rows.map(g => ({ campanhaId: g.campanha_id, centavos: g.centavos })),
			contatosDaDuda: contatos.rows.map(c => ({ anuncioId: c.anuncio_id })),
			leads: leads.rows.map(({ chegou_em, cliente_id, ...l }) => ({
				...l,
				clienteId: cliente_id,
				chegouEm: new Date(chegou_em),
			})),
		}
	}
}

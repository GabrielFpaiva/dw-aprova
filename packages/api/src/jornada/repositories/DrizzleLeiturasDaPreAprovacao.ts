import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type ItemDaFila, LeiturasDaPreAprovacao } from './LeiturasDaPreAprovacao'

/**
 * A régua da fila é a das escritas da pré-aprovação: cliente do app, jornada em `EM_ANALISE`, documentos do app sem
 * negociação (revisar-pr §2, "Escrita que a lista não mostra mais").
 */
@injectable()
export class DrizzleLeiturasDaPreAprovacao extends LeiturasDaPreAprovacao {
	async fila(corretorId: string | null): Promise<ItemDaFila[]> {
		const { rows } = await db.execute<{
			cliente_id: string
			nome: string | null
			enviada_em: Date | string
			aguardando: number
			sem_corretor: boolean
			lead_id: string | null
		}>(sql`
			select c.id as cliente_id, c.nome, j.updated_at as enviada_em,
				(select count(*) from documento d
				 where d.cliente_id = c.id and d.negociacao_id is null and d.origem = 'APP'
					and d.situacao = 'AGUARDANDO_REVISAO')::int as aguardando,
				c.corretor_id is null as sem_corretor,
				case when c.corretor_id is null then
					(select l.id from lead l where l.cliente_id = c.id order by l.created_at desc, l.id desc limit 1)
				end as lead_id
			from jornada j join cliente c on c.id = j.cliente_id
			where j.estado = 'EM_ANALISE' and c.origem = 'APP'
				${corretorId ? sql`and c.corretor_id = ${corretorId}` : sql``}
			order by j.updated_at asc, c.id asc
		`)
		return rows.map(r => ({
			clienteId: r.cliente_id,
			nome: r.nome,
			enviadaEm: new Date(r.enviada_em),
			aguardando: Number(r.aguardando),
			semCorretor: r.sem_corretor,
			leadId: r.lead_id,
		}))
	}

	async leadDoCliente(clienteId: string): Promise<string | null> {
		const { rows } = await db.execute<{ id: string }>(sql`
			select l.id from lead l where l.cliente_id = ${clienteId} order by l.created_at desc, l.id desc limit 1
		`)
		return rows[0]?.id ?? null
	}

	async ultimaRecusa(clienteId: string): Promise<{ em: Date; motivo: string } | null> {
		const { rows } = await db.execute<{ em: Date | string; motivo: string }>(sql`
			select em, dados->>'motivo' as motivo from evento_auditoria
			where acao = 'recusar_pre_aprovacao' and cliente_id = ${clienteId}
			order by em desc limit 1
		`)
		const r = rows[0]
		return r ? { em: new Date(r.em), motivo: r.motivo } : null
	}
}

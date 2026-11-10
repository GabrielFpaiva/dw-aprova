import type { TipoRenda } from '@cliente/enums'
import { ESTADOS_NA_FILA_DO_GERENTE } from '@lead/enums'
import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'

/** O lead que o "Atribuir corretor" envia (task 63): o que está na fila do Gerente, nunca o encerrado. */
const ENVIAVEIS = sql.join(
	ESTADOS_NA_FILA_DO_GERENTE.map(e => sql`${e}`),
	sql`, `,
)

import { LeiturasDaPreAprovacao, type LinhaDaFila } from './LeiturasDaPreAprovacao'

/**
 * A régua da fila é a das escritas da pré-aprovação: cliente do app, jornada em `EM_ANALISE` (revisar-pr §2, "Escrita
 * que a lista não mostra mais"). Quantos documentos esperam sai da primeira leva do app, no usecase: a mesma conta da
 * lista do detalhe (§2, "Contagem que não é a da lista").
 */
/**
 * Quem confere os documentos da pré-aprovação: o dono do cliente (`u`) ativo, corretor ou gerente. A gerente confere
 * no modo corretor (task 118, passo 3, D-5); antes do passo 3 o cliente dela pedia "Atribuir corretor". O mesmo
 * predicado na fila e na ficha.
 */
const CONFERE = sql`coalesce(u.ativo and u.papel in ('CORRETOR', 'GERENTE'), false)`

@injectable()
export class DrizzleLeiturasDaPreAprovacao extends LeiturasDaPreAprovacao {
	async fila(corretorId: string | null): Promise<LinhaDaFila[]> {
		const { rows } = await db.execute<{
			cliente_id: string
			nome: string | null
			enviada_em: Date | string
			renda_tipo: string | null
			sem_corretor_que_confira: boolean
			lead_id: string | null
		}>(sql`
			select c.id as cliente_id, c.nome, j.updated_at as enviada_em, c.renda_tipo::text as renda_tipo,
				not ${CONFERE} as sem_corretor_que_confira,
				case when not ${CONFERE} then
					(select l.id from lead l where l.cliente_id = c.id and l.estado in (${ENVIAVEIS}) order by l.created_at desc, l.id desc limit 1)
				end as lead_id
			from jornada j join cliente c on c.id = j.cliente_id
				left join usuario u on u.id = c.corretor_id
			where j.estado = 'EM_ANALISE' and c.origem = 'APP'
				${corretorId ? sql`and c.corretor_id = ${corretorId}` : sql``}
			order by j.updated_at asc, c.id asc
		`)
		return rows.map(r => ({
			clienteId: r.cliente_id,
			nome: r.nome,
			enviadaEm: new Date(r.enviada_em),
			renda: r.renda_tipo as TipoRenda | null,
			semCorretor: r.sem_corretor_que_confira,
			leadId: r.lead_id,
		}))
	}

	async ehCorretor(usuarioId: string): Promise<boolean> {
		const { rows } = await db.execute<{ confere: boolean }>(
			sql`select ${CONFERE} as confere from usuario u where u.id = ${usuarioId}`,
		)
		return rows[0]?.confere === true
	}

	async leadDoCliente(clienteId: string): Promise<string | null> {
		const { rows } = await db.execute<{ id: string }>(sql`
			select l.id from lead l where l.cliente_id = ${clienteId} and l.estado in (${ENVIAVEIS})
			order by l.created_at desc, l.id desc limit 1
		`)
		return rows[0]?.id ?? null
	}

	async enviadaEm(clienteId: string): Promise<Date | null> {
		const { rows } = await db.execute<{ em: Date | string }>(sql`
			select updated_at as em from jornada where cliente_id = ${clienteId}
		`)
		return rows[0] ? new Date(rows[0].em) : null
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

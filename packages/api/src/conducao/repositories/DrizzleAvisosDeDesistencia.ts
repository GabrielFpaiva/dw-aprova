import { db } from '@shared/db/drizzle'
import type { Transaction } from '@shared/types/UnitOfWork'
import { type SQL, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type AvisoDeDesistenciaPendente, AvisosDeDesistencia } from './AvisosDeDesistencia'

/**
 * O aviso mais recente da negociação `negociacao` (uma expressão SQL do id), se nenhum `manter_venda` o
 * tratou: o aviso de desistência pendente (task 35). Uma linha de `evento_auditoria` com `id`, `motivo`,
 * `por` e `em`, ou nenhuma. Filtra por `entidade` e `entidade_id`, o índice da trilha.
 *
 * "Tratado" é o `manter_venda` que cita o aviso (`dados.avisoId`), e não o que tem hora depois dele (review
 * da #250): o `em` é o `now()` do começo da transação, e um aviso que começou antes e confirmou depois de
 * um "manter" saía com hora anterior e contava como tratado sem que o Gerente o tivesse lido.
 */
export function avisoPendente(negociacao: SQL): SQL {
	return sql`
		select a.id, a.dados ->> 'motivo' as motivo, a.autor_nome as por, a.em
		from (
			select e.id, e.dados, e.autor_nome, e.em
			from evento_auditoria e
			where e.entidade = 'negociacao' and e.entidade_id = ${negociacao} and e.acao = 'avisar_desistencia'
			order by e.em desc, e.id desc
			limit 1
		) a
		where not exists (
			select 1 from evento_auditoria m
			where m.entidade = 'negociacao' and m.entidade_id = ${negociacao} and m.acao = 'manter_venda'
				and m.dados ->> 'avisoId' = a.id::text
		)
	`
}

@injectable()
export class DrizzleAvisosDeDesistencia extends AvisosDeDesistencia {
	async pendente(negociacaoId: string, tx?: Transaction): Promise<AvisoDeDesistenciaPendente | null> {
		const { rows } = await (tx ?? db).execute<{
			id: string
			motivo: string
			por: string | null
			em: string | Date
		}>(avisoPendente(sql`${negociacaoId}::uuid`))
		const aviso = rows[0]
		return aviso ? { id: aviso.id, motivo: aviso.motivo, por: aviso.por, em: new Date(aviso.em) } : null
	}
}

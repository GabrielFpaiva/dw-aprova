import { ACOES_DO_HISTORICO } from '@documento/objects'
import { db } from '@shared/db/drizzle'
import type { Transaction } from '@shared/types/UnitOfWork'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type LinhaDaTrilhaDoDocumento, TrilhaDosDocumentos } from './TrilhaDosDocumentos'

@injectable()
export class DrizzleTrilhaDosDocumentos extends TrilhaDosDocumentos {
	async linhas(
		clienteId: string,
		documentoIds: readonly string[],
		tx?: Transaction,
	): Promise<LinhaDaTrilhaDoDocumento[]> {
		if (documentoIds.length === 0) return []
		/**
		 * `cliente_id` primeiro: é o índice `evento_auditoria_cliente_idx`, e todo evento de documento
		 * grava o cliente. O nome vem de `usuario` pelo `autor_id`, com a cópia do evento de reserva
		 * para quem saiu da equipe.
		 *
		 * O papel é o contrário: o gravado no evento, o da época (review da #150). O papel muda
		 * (`EditarPermissoes`), e é ele que decide se um abrir ou baixar foi de corretor — com o de
		 * hoje, o acesso de um ex-correspondente aparecia como de corretor, e o de um ex-corretor
		 * sumia. `gravarEventos` grava o papel em todo evento de usuário; o de hoje, de `usuario`, é só
		 * o plano B para uma linha antiga que tenha ficado sem ele.
		 */
		const { rows } = await (tx ?? db).execute<{
			id: string
			documento_id: string
			acao: string
			em: string | Date
			autor_tipo: LinhaDaTrilhaDoDocumento['autorTipo']
			autor_id: string | null
			autor_nome: string | null
			autor_papel: string | null
			situacao: string | null
			retomada: boolean | null
			motivo: string | null
			finalidade: string | null
		}>(sql`
			select e.id, e.entidade_id as documento_id, e.acao, e.em, e.autor_tipo, e.autor_id,
				case when e.autor_tipo = 'USUARIO' then coalesce(u.nome, e.autor_nome) end as autor_nome,
				case when e.autor_tipo = 'USUARIO' then coalesce(e.autor_papel, u.papel::text) end as autor_papel,
				e.dados ->> 'situacao' as situacao,
				(e.dados ->> 'retomada')::boolean as retomada,
				case when e.acao = 'devolver_documento' then e.dados ->> 'motivo' end as motivo,
				case when e.acao = 'baixar_documento' then e.dados ->> 'finalidade' end as finalidade
			from evento_auditoria e
				left join usuario u on u.id = e.autor_id and e.autor_tipo = 'USUARIO'
			where e.cliente_id = ${clienteId}
				and e.entidade = 'documento'
				and e.entidade_id in (${sql.join(
					documentoIds.map(id => sql`${id}`),
					sql`, `,
				)})
				and e.acao in (${sql.join(
					ACOES_DO_HISTORICO.map(acao => sql`${acao}`),
					sql`, `,
				)})
			order by e.em, e.id
		`)
		return rows.map(linha => ({
			id: linha.id,
			documentoId: linha.documento_id,
			acao: linha.acao,
			em: new Date(linha.em),
			autorTipo: linha.autor_tipo,
			autorId: linha.autor_id,
			autorNome: linha.autor_nome,
			autorPapel: linha.autor_papel,
			situacao: linha.situacao,
			retomada: linha.retomada,
			motivo: linha.motivo,
			finalidade: linha.finalidade,
		}))
	}
}

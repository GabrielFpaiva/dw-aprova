import { db } from '@shared/db/drizzle'
import {
	ETAPAS_ENCERRADAS,
	negociacao,
	processoCaixa,
	retornoCaixa as tabela,
} from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, eq, isNull, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { RetornoCaixa } from '../entities'
import { TipoRetorno } from '../enums'
import { RetornoCaixaRepository } from './RetornoCaixaRepository'

const entidade = (r: typeof tabela.$inferSelect) =>
	RetornoCaixa.restore({ ...r, tipo: r.tipo as TipoRetorno })
@injectable()
export class DrizzleRetornoCaixaRepository extends RetornoCaixaRepository {
	async anexar(r: RetornoCaixa, tx?: Transaction) {
		await (tx ?? db).insert(tabela).values(r.toProps())
	}
	async listarDoProcesso(id: string, tx?: Transaction) {
		return (
			await (tx ?? db)
				.select()
				.from(tabela)
				.where(eq(tabela.processoId, id))
				.orderBy(asc(tabela.recebidoEm), asc(tabela.id))
		).map(entidade)
	}
	async marcarResolvido(r: RetornoCaixa, tx?: Transaction) {
		const props = r.toProps()
		if (props.tipo !== TipoRetorno.EXIGENCIA || !props.resolvidoEm || !props.resolvidoPor)
			throw new BaseError('RETORNO_NAO_ADMITE_RESOLUCAO')
		const rows = await (tx ?? db)
			.update(tabela)
			.set({ resolvidoEm: props.resolvidoEm, resolvidoPor: props.resolvidoPor })
			.where(
				and(
					eq(tabela.id, props.id),
					eq(tabela.processoId, props.processoId),
					eq(tabela.tipo, 'EXIGENCIA'),
					isNull(tabela.resolvidoEm),
				),
			)
			.returning({ id: tabela.id })
		if (!rows.length) throw new BaseError('PENDENCIA_JA_RESOLVIDA')
	}
	/**
	 * `PENDENCIA → APROVADO` e `PENDENCIA → RECUSADO` são transições legítimas: a Caixa
	 * responde por cima da exigência em vez de esperar a resposta, e as linhas antigas ficam
	 * abertas no histórico. Sem o filtro pela etapa do processo elas seguiriam para sempre na
	 * fila do corretor, com cara de tarefa que ainda dá para fazer. Mesma coisa com a
	 * negociação encerrada: ninguém vai atrás de exigência de venda cancelada.
	 */
	async listarExigenciasAbertasDoCorretor(corretorId: string | undefined, pagina: Pagina, tx?: Transaction) {
		const rows = await (tx ?? db)
			.select({ retorno: tabela })
			.from(tabela)
			.innerJoin(processoCaixa, eq(tabela.processoId, processoCaixa.id))
			.innerJoin(negociacao, eq(processoCaixa.negociacaoId, negociacao.id))
			.where(
				and(
					eq(tabela.tipo, 'EXIGENCIA'),
					isNull(tabela.resolvidoEm),
					eq(processoCaixa.etapa, 'PENDENCIA'),
					notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS]),
					corretorId ? eq(negociacao.corretorId, corretorId) : undefined,
				),
			)
			.orderBy(asc(tabela.recebidoEm), asc(tabela.id))
			.limit(pagina.limite)
			.offset(pagina.offset)
		return rows.map(r => entidade(r.retorno))
	}
}

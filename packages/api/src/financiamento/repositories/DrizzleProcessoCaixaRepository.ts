import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS, negociacao, processoCaixa as tabela } from '@shared/db/drizzle/schema'
import { ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, notInArray, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ProcessoCaixa, type ProcessoCaixaProps } from '../entities'
import {
	type Banco,
	ETAPAS_ENCERRADAS_PROCESSO,
	type EtapaProcesso,
	type ResultadoAnaliseCredito,
} from '../enums'
import { type FiltroProcessos, ProcessoCaixaRepository } from './ProcessoCaixaRepository'

const entidade = ({
	creditoResultado,
	creditoCondicao,
	creditoEm,
	creditoPor,
	creditoDescricao,
	creditoPrintChave,
	creditoPrintTipo,
	aceiteEm,
	aceitePor,
	formularioChave,
	formularioEm,
	formularioPor,
	entrevistaEm,
	entrevistaPor,
	assinadoEm,
	assinadoPor,
	assinadoChave,
	...p
}: typeof tabela.$inferSelect) =>
	ProcessoCaixa.restore({
		...p,
		// Cada marco anda inteiro (`processo_caixa_marcos_check`); o `restore` confere o resto.
		aceite: aceiteEm && aceitePor ? { em: aceiteEm, por: aceitePor } : null,
		formulario:
			formularioChave && formularioEm && formularioPor
				? { chave: formularioChave, em: formularioEm, por: formularioPor }
				: null,
		entrevista: entrevistaEm && entrevistaPor ? { em: entrevistaEm, por: entrevistaPor } : null,
		assinadoRecebido:
			assinadoEm && assinadoPor ? { em: assinadoEm, por: assinadoPor, chave: assinadoChave } : null,
		etapa: p.etapa as EtapaProcesso,
		// task 33: o `CHECK` prende à lista; o `restore` confere de novo
		banco: p.banco as Banco | null,
		// As quatro andam juntas (`processo_caixa_credito_check`); o `restore` confere o resto.
		credito:
			creditoResultado && creditoEm && creditoPor
				? {
						resultado: creditoResultado as ResultadoAnaliseCredito,
						condicao: creditoCondicao,
						em: creditoEm,
						por: creditoPor,
						// Os anexos da task 96: a chave e o tipo andam juntos (`processo_caixa_credito_anexos_check`).
						descricao: creditoDescricao,
						print:
							creditoPrintChave && creditoPrintTipo
								? { chave: creditoPrintChave, contentType: creditoPrintTipo }
								: null,
					}
				: null,
	})

/** As colunas do crédito, nulas até a análise. */
const colunasDoCredito = (c: ProcessoCaixaProps['credito']) => ({
	creditoResultado: c?.resultado ?? null,
	creditoCondicao: c?.condicao ?? null,
	creditoEm: c?.em ?? null,
	creditoPor: c?.por ?? null,
	creditoDescricao: c?.descricao ?? null,
	creditoPrintChave: c?.print?.chave ?? null,
	creditoPrintTipo: c?.print?.contentType ?? null,
})
/** As colunas dos quatro marcos da assinatura (task 03), nulas até o registro. */
const colunasDosMarcos = (m: ReturnType<ProcessoCaixa['toProps']>) => ({
	aceiteEm: m.aceite?.em ?? null,
	aceitePor: m.aceite?.por ?? null,
	formularioChave: m.formulario?.chave ?? null,
	formularioEm: m.formulario?.em ?? null,
	formularioPor: m.formulario?.por ?? null,
	entrevistaEm: m.entrevista?.em ?? null,
	entrevistaPor: m.entrevista?.por ?? null,
	assinadoEm: m.assinadoRecebido?.em ?? null,
	assinadoPor: m.assinadoRecebido?.por ?? null,
	assinadoChave: m.assinadoRecebido?.chave ?? null,
})
@injectable()
export class DrizzleProcessoCaixaRepository extends ProcessoCaixaRepository {
	async findById(id: string, tx?: Transaction) {
		const query = (tx ?? db).select().from(tabela).where(eq(tabela.id, id)).limit(1)
		// Serializa alterações da raiz e dos filhos do mesmo processo.
		const [row] = await (tx ? query.for('update') : query)
		return row ? entidade(row) : null
	}
	async findVivoDaNegociacao(id: string, tx?: Transaction) {
		const [row] = await (tx ?? db)
			.select()
			.from(tabela)
			.where(and(eq(tabela.negociacaoId, id), notInArray(tabela.etapa, [...ETAPAS_ENCERRADAS_PROCESSO])))
			.limit(1)
		return row ? entidade(row) : null
	}
	async findAtivoDoCliente(id: string, tx?: Transaction) {
		const [row] = await (tx ?? db)
			.select({ processo: tabela })
			.from(tabela)
			.innerJoin(negociacao, eq(tabela.negociacaoId, negociacao.id))
			.where(and(eq(negociacao.clienteId, id), notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS])))
			.orderBy(
				// Encerrado por último; o CHECK amarra `encerrado_em` às etapas terminais, então a
				// coluna responde pela lista inteira, sem repetir rótulo aqui.
				sql`case when ${tabela.encerradoEm} is not null then 1 else 0 end`,
				desc(tabela.criadoEm),
				desc(tabela.id),
			)
			.limit(1)
		return row ? entidade(row.processo) : null
	}
	async listar(filtro: FiltroProcessos, pagina: Pagina, tx?: Transaction) {
		const rows = await (tx ?? db)
			.select({ processo: tabela })
			.from(tabela)
			.innerJoin(negociacao, eq(tabela.negociacaoId, negociacao.id))
			.where(
				and(
					filtro.etapa
						? eq(tabela.etapa, filtro.etapa)
						: notInArray(tabela.etapa, [...ETAPAS_ENCERRADAS_PROCESSO]),
					filtro.correspondenteId ? eq(negociacao.correspondenteId, filtro.correspondenteId) : undefined,
				),
			)
			.orderBy(desc(tabela.criadoEm), desc(tabela.id))
			.limit(pagina.limite)
			.offset(pagina.offset)
		return rows.map(r => entidade(r.processo))
	}
	async salvar(p: ProcessoCaixa, tx?: Transaction) {
		const todas = p.toProps()
		const { credito, aceite: _a, formulario: _f, entrevista: _e, assinadoRecebido: _s, ...props } = todas
		const marcos = colunasDosMarcos(todas)
		try {
			await (tx ?? db)
				.insert(tabela)
				.values({ ...props, ...colunasDoCredito(credito), ...marcos })
				.onConflictDoUpdate({
					target: tabela.id,
					set: {
						etapa: props.etapa,
						protocolo: props.protocolo,
						enviadoEm: props.enviadoEm,
						banco: props.banco,
						atualizadoEm: props.atualizadoEm,
						encerradoEm: props.encerradoEm,
						...colunasDoCredito(credito),
						...marcos,
					},
				})
		} catch (erro) {
			if (ehViolacaoDeUnicidade(erro, 'processo_caixa_negociacao_vivo_unico'))
				throw new BaseError('PROCESSO_JA_ABERTO')
			if (ehViolacaoDeUnicidade(erro, 'processo_caixa_protocolo_unico'))
				throw new BaseError('PROTOCOLO_JA_USADO')
			throw erro
		}
	}
}

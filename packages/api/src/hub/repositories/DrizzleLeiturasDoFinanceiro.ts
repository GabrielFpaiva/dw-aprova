import { EtapaFinanceiro, ORDEM_DO_FINANCEIRO } from '@financeiro/enums'
import { financeiroDaLinha } from '@financeiro/repositories/DrizzleFinanceiroRepository'
import { vistaDoFinanceiro } from '@financeiro/usecases/schemas'
import { preferenciaDescrita } from '@shared/db/alvoNoSql'
import { db } from '@shared/db/drizzle'
import { cliente, empreendimento, financeiro, negociacao, unidade, usuario } from '@shared/db/drizzle/schema'
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm'
import type { AbaDoFinanceiro, FilaDoFinanceiroLida, FinanceiroLido } from './LeiturasDoHub'

/** Quantas linhas a fila traz; a contagem conta todas, e a tela avisa quando cortou. */
export const LIMITE_DA_FILA_DO_FINANCEIRO = 100

/**
 * O financeiro de uma negociação, na forma da rota do módulo (`GET /negociacoes/:id/financeiro`), para
 * os painéis da B08, da A06 e da C02 (task 69). Quem chama já conferiu o alcance. Passa pelo mesmo
 * `restore` do repositório: a linha que a entidade recusaria não chega à tela por outro caminho.
 */
export async function financeiroDaNegociacao(negociacaoId: string): Promise<FinanceiroLido | null> {
	const [linha] = await db.select().from(financeiro).where(eq(financeiro.negociacaoId, negociacaoId)).limit(1)
	return linha ? vistaDoFinanceiro(financeiroDaLinha(linha)) : null
}

/**
 * A negociação cancelada depois da conformidade guarda um financeiro que não anda (409
 * `NEGOCIACAO_ENCERRADA`): na fila seria um item sem ação, então fica de fora — da lista e da contagem.
 * A entregue fica: o financeiro dela anda (`financeiroAnda`).
 */
const NA_FILA = ne(negociacao.etapa, 'CANCELADA')

/**
 * `GET /financeiros` (task 69). Sem `etapa`, os em aberto (tudo menos o encerrado), do que espera há
 * mais tempo (`atualizado_em`, a última etapa registrada) para o mais recente; os encerrados, do mais
 * recente para o mais antigo. Desempate pelo id, para a ordem não trocar entre duas leituras.
 */
export async function filaDoFinanceiro(etapa?: EtapaFinanceiro): Promise<FilaDoFinanceiroLida> {
	const [numeros] = await db
		.select({
			EM_ABERTO: sql<number>`count(*) filter (where ${financeiro.etapa} <> 'ENCERRADO')::int`,
			...Object.fromEntries(
				ORDEM_DO_FINANCEIRO.map(e => [
					e,
					sql<number>`count(*) filter (where ${financeiro.etapa} = ${e})::int`,
				]),
			),
		})
		.from(financeiro)
		.innerJoin(negociacao, eq(negociacao.id, financeiro.negociacaoId))
		.where(NA_FILA)
	const contagem = Object.fromEntries(
		(['EM_ABERTO', ...ORDEM_DO_FINANCEIRO] as AbaDoFinanceiro[]).map(aba => [
			aba,
			Number((numeros as Record<string, number> | undefined)?.[aba] ?? 0),
		]),
	) as Record<AbaDoFinanceiro, number>

	const encerrados = etapa === EtapaFinanceiro.ENCERRADO
	const linhas = await db
		.select({
			financeiro,
			clienteId: cliente.id,
			cliente: sql<string>`coalesce(${cliente.nome}, 'Cliente sem nome')`,
			// a unidade (o de antes) ou a preferência de andar (task 93)
			unidade: sql<string>`${empreendimento.nome} || ' · ' || coalesce(${unidade.bloco} || ' · ' || ${unidade.numero}, ${sql.raw(preferenciaDescrita('negociacao.preferencia_andar'))})`,
			corretor: usuario.nome,
		})
		.from(financeiro)
		.innerJoin(negociacao, eq(negociacao.id, financeiro.negociacaoId))
		.innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
		.leftJoin(unidade, eq(unidade.id, negociacao.unidadeId))
		.innerJoin(empreendimento, eq(empreendimento.id, negociacao.empreendimentoId))
		.innerJoin(usuario, eq(usuario.id, negociacao.corretorId))
		.where(
			and(NA_FILA, etapa ? eq(financeiro.etapa, etapa) : ne(financeiro.etapa, EtapaFinanceiro.ENCERRADO)),
		)
		.orderBy(
			...(encerrados
				? [desc(financeiro.encerradoEm), desc(financeiro.id)]
				: [asc(financeiro.atualizadoEm), asc(financeiro.id)]),
		)
		.limit(LIMITE_DA_FILA_DO_FINANCEIRO)

	return {
		contagem,
		itens: linhas.map(l => ({
			negociacao: {
				id: l.financeiro.negociacaoId,
				clienteId: l.clienteId,
				cliente: l.cliente,
				unidade: l.unidade,
				corretor: l.corretor,
			},
			financeiro: vistaDoFinanceiro(financeiroDaLinha(l.financeiro)),
		})),
	}
}

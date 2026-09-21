import { mesCivil } from '@hub/objects'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	ETAPAS_ENCERRADAS,
	empreendimento,
	eventoAuditoria,
	negociacao,
	solicitacao,
	unidade,
	usuario,
} from '@shared/db/drizzle/schema'
import { and, asc, count, eq, gte, inArray, lt, notInArray, sql } from 'drizzle-orm'
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core'
import { injectable } from 'tsyringe-neo'
import { LeiturasDoHub, type VisaoGeralLida } from './LeiturasDoHub'

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000

/** "Vista Norte · T1 · 302" — o jeito como toda tela do Hub nomeia uma unidade. */
const nomeDaUnidade = (emp: { nome: AnyPgColumn }, uni: { bloco: AnyPgColumn; numero: AnyPgColumn }) =>
	sql<string>`${emp.nome} || ' · ' || ${uni.bloco} || ' · ' || ${uni.numero}`

@injectable()
export class DrizzleLeiturasDoHub extends LeiturasDoHub {
	async visaoGeral(agora: Date): Promise<VisaoGeralLida> {
		const viva = notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS])
		const semana = new Date(agora.getTime() - SEMANA_MS)
		const [ativas] = await db
			.select({
				total: count(),
				iniciadasNaSemana: sql<number>`count(*) filter (where ${negociacao.createdAt} >= ${semana})`.mapWith(
					Number,
				),
			})
			.from(negociacao)
			.where(viva)

		const vendasEntre = async ({ inicio, fim }: { inicio: Date; fim: Date }) => {
			const [linha] = await db
				.select({ total: count() })
				.from(eventoAuditoria)
				.where(
					and(
						eq(eventoAuditoria.acao, 'avancar_etapa'),
						sql`${eventoAuditoria.dados} ->> 'para' = 'CONTRATO_ASSINADO'`,
						gte(eventoAuditoria.em, inicio),
						lt(eventoAuditoria.em, fim),
					),
				)
			return linha?.total ?? 0
		}

		const uAtual = alias(unidade, 'unidade_atual')
		const eAtual = alias(empreendimento, 'empreendimento_atual')
		const uNova = alias(unidade, 'unidade_nova')
		const eNova = alias(empreendimento, 'empreendimento_nova')
		const decisoes = await db
			.select({
				id: solicitacao.id,
				negociacaoId: solicitacao.negociacaoId,
				tipo: solicitacao.tipo,
				cliente: sql<string>`coalesce(${cliente.nome}, 'Cliente sem nome')`,
				unidadeAtual: nomeDaUnidade(eAtual, uAtual),
				unidadeNova: sql<
					string | null
				>`case when ${uNova.id} is null then null else ${nomeDaUnidade(eNova, uNova)} end`,
				motivo: solicitacao.motivo,
				solicitante: usuario.nome,
				criadaEm: solicitacao.createdAt,
			})
			.from(solicitacao)
			.innerJoin(negociacao, eq(negociacao.id, solicitacao.negociacaoId))
			.innerJoin(cliente, eq(cliente.id, negociacao.clienteId))
			.innerJoin(uAtual, eq(uAtual.id, negociacao.unidadeId))
			.innerJoin(eAtual, eq(eAtual.id, uAtual.empreendimentoId))
			.leftJoin(uNova, eq(uNova.id, solicitacao.unidadeNovaId))
			.leftJoin(eNova, eq(eNova.id, uNova.empreendimentoId))
			.innerJoin(usuario, eq(usuario.id, solicitacao.solicitanteId))
			.where(
				and(
					eq(solicitacao.estado, 'PENDENTE'),
					inArray(solicitacao.tipo, ['TROCA_DE_UNIDADE', 'CANCELAMENTO']),
				),
			)
			.orderBy(asc(solicitacao.createdAt))
			.limit(50)

		return {
			negociacoesAtivas: { total: ativas?.total ?? 0, iniciadasNaSemana: ativas?.iniciadasNaSemana ?? 0 },
			vendas: {
				noMes: await vendasEntre(mesCivil(agora)),
				noMesAnterior: await vendasEntre(mesCivil(agora, -1)),
			},
			decisoes: decisoes as VisaoGeralLida['decisoes'],
		}
	}
}

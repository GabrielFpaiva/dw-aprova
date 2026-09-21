import { mascararCpf, mesCivil } from '@hub/objects'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	ETAPAS_ENCERRADAS,
	empreendimento,
	eventoAuditoria,
	lead,
	negociacao,
	solicitacao,
	unidade,
	usuario,
} from '@shared/db/drizzle/schema'
import { and, asc, count, eq, gte, inArray, lt, notInArray, type SQL, sql } from 'drizzle-orm'
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core'
import { injectable } from 'tsyringe-neo'
import {
	ESTADOS_DA_FILA,
	type EstadoNaFila,
	type FilaDeLeadsLida,
	LeiturasDoHub,
	type VisaoGeralLida,
} from './LeiturasDoHub'

const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS
/** Aproximação declarada do prazo de contato do lead, que o domínio ainda não tem. */
const PRAZO_DE_CONTATO_MS = 2 * DIA_MS

const contar = (condicao: SQL) => sql<number>`count(*) filter (where ${condicao})`.mapWith(Number)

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

	async filaDeLeads(agora: Date, estado?: EstadoNaFila): Promise<FilaDeLeadsLida> {
		const naFila = inArray(lead.estado, [...ESTADOS_DA_FILA])
		const mes = mesCivil(agora)
		const contatados = inArray(lead.estado, [
			'CONTATO_REALIZADO',
			'EM_AVALIACAO',
			'RECUPERADO',
			'SEM_POSSIBILIDADE',
		])
		const [n] = await db
			.select({
				naFila: contar(naFila),
				novosNaSemana: contar(and(naFila, gte(lead.createdAt, new Date(agora.getTime() - SEMANA_MS))) as SQL),
				contatoPendente: contar(eq(lead.estado, 'CONTATO_PENDENTE')),
				contatoParado: contar(
					and(
						eq(lead.estado, 'CONTATO_PENDENTE'),
						lt(lead.updatedAt, new Date(agora.getTime() - PRAZO_DE_CONTATO_MS)),
					) as SQL,
				),
				recuperadosNoMes: contar(
					and(
						eq(lead.estado, 'RECUPERADO'),
						gte(lead.liberadoEm, mes.inicio),
						lt(lead.liberadoEm, mes.fim),
					) as SQL,
				),
				recuperados: contar(eq(lead.estado, 'RECUPERADO')),
				contatados: contar(contatados),
				...Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, contar(eq(lead.estado, e))])),
			})
			.from(lead)
		const numeros = n as Record<string, number>

		const linhas = await db
			.select({
				id: lead.id,
				clienteId: cliente.id,
				nome: sql<string>`coalesce(${cliente.nome}, 'Cliente sem nome')`,
				cpf: cliente.cpf,
				corretor: usuario.nome,
				desdeEm: lead.createdAt,
				estado: lead.estado,
			})
			.from(lead)
			.innerJoin(cliente, eq(cliente.id, lead.clienteId))
			.leftJoin(usuario, eq(usuario.id, cliente.corretorId))
			.where(estado ? eq(lead.estado, estado) : naFila)
			.orderBy(asc(lead.createdAt))
			.limit(50)

		return {
			indicadores: {
				naFila: numeros.naFila ?? 0,
				novosNaSemana: numeros.novosNaSemana ?? 0,
				contatoPendente: numeros.contatoPendente ?? 0,
				contatoParado: numeros.contatoParado ?? 0,
				recuperadosNoMes: numeros.recuperadosNoMes ?? 0,
				recuperadosSobreContatados: numeros.contatados
					? Math.round((100 * (numeros.recuperados ?? 0)) / numeros.contatados)
					: 0,
			},
			contagem: {
				TODOS: numeros.naFila ?? 0,
				...(Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, numeros[e] ?? 0])) as Record<
					EstadoNaFila,
					number
				>),
			},
			leads: linhas.map(l => ({
				...l,
				cpf: mascararCpf(l.cpf),
				motivo: null,
				estado: l.estado as EstadoNaFila,
			})),
		}
	}
}

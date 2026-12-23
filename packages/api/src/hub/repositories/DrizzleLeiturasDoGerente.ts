import { avisoPendente } from '@conducao/repositories'
import { mascararCpf, mesCivil } from '@hub/objects'
import { destinosDoForcarDoLead, podeEncerrarSemPossibilidade } from '@lead/entities'
import { type EstadoLead, type OrigemDoLead, type TriagemDoLead, triagemEncerrada } from '@lead/enums'
import { ACOES_DA_DISTRIBUICAO_NO_LEAD, REGRAS_DA_DISTRIBUICAO_PADRAO } from '@lead/objects'
import { Mes } from '@meta/objects'
import { prazosVigentes } from '@regra/repositories'
import { GERENTE_NO_BANCO } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { avisadosPelaGerente } from '@shared/notificacao/regras'
import type { Transaction } from '@shared/types/UnitOfWork'
import { type SQL, sql } from 'drizzle-orm'
import { ENVIO_NA_LINHA, envioAguardando, LEAD_NA_FILA_DO_GERENTE, ULTIMO_ENVIO_DO_LEAD } from './envioDoLead'
import {
	type DesempenhoDoCorretorLido,
	type DesempenhoDosCorretoresLido,
	ESTADOS_DA_FILA,
	type EstadoNaFila,
	type FilaDePedidosLida,
	type FiltroDeAtribuicao,
	type FiltroDeCreditoDoLead,
	type FiltroDeOrigem,
	type FiltroDeTriagem,
	type FiltroDosLeadsDoGerente,
	type LeadsDoGerenteLidos,
	type OrdemDaFila,
	type TriagemDelegadaLida,
	type VisaoGeralDoGerenteLida,
} from './LeiturasDoHub'
import { lerPagina, ordemPelaEntrada, POR_PAGINA_DE_LEADS_E_CLIENTES } from './paginacao'
import { PROXIMO_CONTATO, podeLiberar } from './reguaDoLead'

/** Onde a A15 conta "vence em até 3 dias": a visão geral mostra os mesmos pedidos. */
const URGENTE_EM_DIAS = 3

const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS
/** O corte das triagens delegadas ao correspondente. */
const LINHAS_DA_FILA = 50

/**
 * A busca da fila: trecho do nome, sem diferença de maiúsculas, ou dígitos do CPF (três ou mais) —
 * a mesma régua da busca da B04 (`DrizzleLeiturasDoCorretor.filtroDaBusca`). `%` e `_` são letras.
 */
export function filtroDaBuscaDeLeads(busca: string | undefined): SQL {
	const texto = busca?.trim() ?? ''
	if (!texto) return sql``
	const literal = (valor: string) => `%${valor.replace(/[\\%_]/g, c => `\\${c}`)}%`
	const digitos = texto.replace(/\D/g, '')
	// o lead da captura (task 60) não tem cliente: o nome é o que a pessoa deixou
	return sql`and (
		coalesce(c.nome, l.nome) ilike ${literal(texto)}
		${digitos.length >= 3 ? sql`or c.cpf like ${literal(digitos)}` : sql``}
	)`
}

/**
 * O recorte pela triagem (task 72): o resultado gravado, "não triado" (sem triagem, delegado ou não) ou
 * "delegada" (a delegação viva, triado ou não — a segunda opinião da task 62). Colunas do próprio lead.
 */
function filtroDaTriagem(triagem: FiltroDeTriagem | undefined): SQL {
	if (!triagem) return sql``
	if (triagem === 'NAO_TRIADO') return sql`and l.triagem is null`
	if (triagem === 'DELEGADA') return sql`and l.triagem_delegada_a is not null`
	return sql`and l.triagem = ${triagem}`
}

/**
 * O recorte pela atribuição (task 72): "aguardando aceite" é o lead com envio no prazo — o `EnviarLead` só
 * deixa um vivo por lead, e o índice `(lead_id, ordem)` do envio serve o `exists`; "sem corretor" é quem
 * espera o Gerente enviar: sem responsável e sem envio no prazo (o recusado e o expirado voltaram a ele).
 * O prazo é contado pelo `agora` da leitura, o mesmo relógio da coluna do envio na linha.
 */
function filtroDaAtribuicao(atribuicao: FiltroDeAtribuicao | undefined, responsavel: SQL, agora: Date): SQL {
	if (!atribuicao) return sql``
	const aguardando = sql`exists (select 1 from envio_de_lead e where e.lead_id = l.id and ${envioAguardando(agora)})`
	if (atribuicao === 'AGUARDANDO_ACEITE') return sql`and ${aguardando}`
	if (atribuicao === 'ACEITO') return sql`and envio.situacao = 'ACEITO'`
	// task 76: o estado do último envio, e o respondido só enquanto a linha o mostra (`ENVIO_NA_LINHA`)
	if (atribuicao === 'EXPIRADO' || atribuicao === 'RECUSADO') {
		return sql`and envio.situacao = ${atribuicao} and ${ENVIO_NA_LINHA(agora, responsavel)}`
	}
	return sql`and ${responsavel} is null and not ${aguardando}`
}

/** O recorte pela origem do lead (task 76): uma das origens do "Novo lead", ou o lead sem origem. */
export function filtroDaOrigem(origem: FiltroDeOrigem | undefined): SQL {
	if (!origem) return sql``
	if (origem === 'SEM_ORIGEM') return sql`and l.origem is null`
	return sql`and l.origem = ${origem}`
}

/**
 * O recorte pelo crédito (task 76): o resultado da última análise de crédito do cliente do lead — a mais
 * recente por `credito_em` entre os processos de qualquer negociação dele. O lead da captura, sem cliente, e
 * o cliente sem análise não entram em nenhum resultado.
 */
function filtroDoCredito(credito: FiltroDeCreditoDoLead | undefined): SQL {
	if (!credito) return sql``
	return sql`and (
		select p.credito_resultado::text
		from processo_caixa p join negociacao n on n.id = p.negociacao_id
		where n.cliente_id = l.cliente_id and p.credito_resultado is not null
		order by p.credito_em desc, p.id desc
		limit 1
	) = ${credito}`
}

/** Os filtros da atribuição que leem o último envio (alias `envio`, `ULTIMO_ENVIO_DO_LEAD`). */
const FILTROS_DO_ULTIMO_ENVIO: ReadonlySet<FiltroDeAtribuicao> = new Set(['ACEITO', 'EXPIRADO', 'RECUSADO'])

/**
 * A régua da fila do Gerente (A02): a de `envioDoLead` (task 63), que a lista de triagens do
 * correspondente (task 62) e os envios da B02 também usam. Uma só, para as três nunca divergirem.
 */
const NA_FILA_DO_GERENTE = LEAD_NA_FILA_DO_GERENTE

/**
 * A ordem da lista da A02. A de sempre: os vencendo o prazo primeiro, do mais parado, depois o mais antigo.
 * `RECENTES` (task 95) e `ANTIGOS` (17/11): pela entrada do lead (`ordemPelaEntrada`).
 */
function ordemDaFila(ordem: OrdemDaFila | undefined, vencendo: SQL): SQL {
	if (ordem) return ordemPelaEntrada(ordem)
	return sql`${vencendo} desc, l.updated_at asc, l.id asc`
}

/**
 * A02 · Leads para recuperar, do Gerente (task 53). A régua da fila é a da B02 — quem já tem negociação
 * viva não está mais "para recuperar" — sem o recorte da carteira: o Gerente vê todos os corretores.
 *
 * Desde a task 60 a fila tem também o lead da captura, sem cliente: vem com o nome que a pessoa deixou,
 * sem CPF e sem corretor. O cliente sem corretor (o do app sem link, o que o Gerente cadastrou) também
 * vem sem corretor: é o que espera a atribuição (task 63).
 *
 * O corretor escolhido recorta tudo (lista, contagem, indicadores), e a triagem e a atribuição também
 * (task 72): são recortes da fila, e o número da aba conta o que a lista da aba mostra. A aba e a busca
 * recortam só a lista, para as abas continuarem dizendo quanto há em cada estado. Os recuperados medem
 * trabalho feito, fora da fila, e seguem só o corretor. "Vencendo o prazo" é o `CONTATO_PENDENTE` parado
 * há mais que o prazo da G05, lido agora: a mudança do Gerente na regra vale na próxima leitura.
 */
export async function leadsDoGerente(
	agora: Date,
	filtro: FiltroDosLeadsDoGerente,
	gerenteId: string,
): Promise<LeadsDoGerenteLidos> {
	const { leadSemContatoDias } = await prazosVigentes()
	const vencido = new Date(agora.getTime() - leadSemContatoDias * DIA_MS).toISOString()
	const semana = new Date(agora.getTime() - SEMANA_MS).toISOString()
	const mes = mesCivil(agora)

	/** O responsável: o do cliente, ou o do lead da captura que aceitaram (task 63). */
	const responsavel = sql`coalesce(c.corretor_id, l.responsavel_id)`
	const doCorretor = filtro.corretorId ? sql`and ${responsavel} = ${filtro.corretorId}` : sql``
	// task 72: triagem e atribuição recortam a fila como o corretor — lista, abas e indicadores da fila
	const naFila = sql`${NA_FILA_DO_GERENTE} ${doCorretor} ${filtroDaTriagem(filtro.triagem)}
		${filtroDaAtribuicao(filtro.atribuicao, responsavel, agora)} ${filtroDaOrigem(filtro.origem)}
		${filtroDoCredito(filtro.credito)}`
	const vencendo = sql`(l.estado = 'CONTATO_PENDENTE' and l.updated_at < ${vencido}::timestamptz)`
	/**
	 * A aba recorta só a lista. "Vencendo o prazo" (125-D, L-5) é o mesmo fragmento dos indicadores e vale no lugar
	 * do `estado`: o par nunca se soma, o `estado` com `prazo` é ignorado.
	 */
	const recorteDaAba = filtro.prazo
		? sql`and ${vencendo}`
		: filtro.estado
			? sql`and l.estado = ${filtro.estado}`
			: sql``
	/** O último envio só entra na contagem quando o filtro da atribuição o lê (task 76, review da #197). */
	const ultimoEnvio = FILTROS_DO_ULTIMO_ENVIO.has(filtro.atribuicao as FiltroDeAtribuicao)
		? ULTIMO_ENVIO_DO_LEAD(agora)
		: sql``

	type Linha = {
		id: string
		cliente_id: string | null
		cliente: string | null
		cpf: string | null
		corretor: string | null
		corretor_id: string | null
		esperando_desde_em: string
		estado: EstadoNaFila
		vencendo: boolean
		origem: string | null
		envio_situacao: 'AGUARDANDO' | 'ACEITO' | 'RECUSADO' | 'EXPIRADO' | null
		envio_corretor: string | null
		envio_expira_em: string | null
		envio_na_linha: boolean
		envio_automatico: boolean | null
		envio_tentativa: number | string | null
		tentativas_da_distribuicao: number
		telefone: string | null
		triagem: TriagemDoLead | null
		triagem_descricao: string | null
		delegada_a_id: string | null
		delegada_a: string | null
		sugestao_id: string | null
		sugestao_nome: string | null
		jornada: string | null
		por_fora: boolean | null
	}
	const consulta = sql`
		select l.id, l.cliente_id, coalesce(c.nome, l.nome) as cliente, c.cpf, u.nome as corretor, u.id as corretor_id, l.origem,
			l.updated_at as esperando_desde_em, l.estado, ${vencendo} as vencendo,
			envio.situacao as envio_situacao, envio.corretor as envio_corretor, envio.expira_em as envio_expira_em,
			${ENVIO_NA_LINHA(agora, responsavel)} as envio_na_linha,
			envio.automatico as envio_automatico, envio.tentativa as envio_tentativa,
			coalesce((select d.tentativas from distribuicao_de_leads d), ${REGRAS_DA_DISTRIBUICAO_PADRAO.tentativas}) as tentativas_da_distribuicao,
			-- task 62: o contato para a triagem (o da captura mora no lead) e a triagem com a delegação
			coalesce(c.telefone, l.telefone) as telefone, l.triagem, l.triagem_descricao,
			l.triagem_delegada_a as delegada_a_id, d.nome as delegada_a,
			sugestao.id as sugestao_id, sugestao.nome as sugestao_nome,
			-- o "Liberar" que a gerente faz no lugar do corretor (21/12): a jornada travada, como na B02
			(select j.estado::text from jornada j where j.cliente_id = l.cliente_id limit 1) as jornada,
			-- a etapa de agora veio do "Avançar para…" da gerente, sem outro evento do lead depois (21/12); os da
			-- distribuição automática (envio, devolução, cobrança) não contam: são do sistema e não mudam a etapa (#439)
			(select e.acao = 'forcar_etapa' and e.dados ->> 'direcao' = 'AVANCAR' from evento_auditoria e
				where e.entidade = 'lead' and e.entidade_id = l.id
					and e.acao not in (${sql.join(
						ACOES_DA_DISTRIBUICAO_NO_LEAD.map(a => sql`${a}`),
						sql`, `,
					)})
				order by e.em desc limit 1) as por_fora
		from lead l
			-- left: o lead da captura (task 60) chega antes do CPF, sem cliente
			left join cliente c on c.id = l.cliente_id
			left join usuario u on u.id = ${responsavel}
			left join usuario d on d.id = l.triagem_delegada_a
			-- o último envio ao corretor (task 63), com a situação pelo relógio desta leitura
			${ULTIMO_ENVIO_DO_LEAD(agora)}
			-- task 75: o cliente com o mesmo WhatsApp do lead da captura, como sugestão para o vínculo
			left join lateral (
				select sc.id, sc.nome from cliente sc
				where l.cliente_id is null and sc.telefone = l.telefone
				order by sc.created_at, sc.id
				limit 1
			) sugestao on true
		where ${naFila}
			${recorteDaAba}
			${filtroDaBuscaDeLeads(filtro.busca)}
	`
	const ordem = sql`order by ${ordemDaFila(filtro.ordem, vencendo)}`
	// task 121: de 10 em 10, com o total do recorte da lista
	const { linhas: rows, pagina: lida } = await lerPagina<Linha>(
		consulta,
		ordem,
		filtro.pagina ?? 1,
		POR_PAGINA_DE_LEADS_E_CLIENTES,
	)

	/**
	 * A contagem e os indicadores numa passada: o `filter` de cada número sobre o recorte do corretor. A régua
	 * da fila (`naFila`, com as subconsultas da negociação viva e do crédito) é calculada uma vez por lead, na
	 * CTE materializada, e não de novo em cada `filter` (review da #197).
	 */
	const [n] = (
		await db.execute<Record<string, number>>(sql`
			with linhas as materialized (
				select l.estado, l.created_at, l.liberado_em, ${vencendo} as vencendo,
					(${naFila}) as na_fila, (true ${doCorretor}) as do_corretor
				from lead l left join cliente c on c.id = l.cliente_id
					${ultimoEnvio}
			)
			select
				count(*) filter (where na_fila)::int as "naFila",
				count(*) filter (where na_fila and created_at >= ${semana}::timestamptz)::int as "novosNaSemana",
				count(*) filter (where na_fila and estado = 'CONTATO_PENDENTE')::int as "contatoPendente",
				count(*) filter (where na_fila and vencendo)::int as "vencendoOPrazo",
				${sql.join(
					ESTADOS_DA_FILA.map(
						e => sql`count(*) filter (where na_fila and estado = ${e})::int as ${sql.identifier(e)}`,
					),
					sql`, `,
				)},
				-- Os de recuperação medem trabalho feito, e não saem quando o recuperado vira negociação.
				count(*) filter (where estado = 'RECUPERADO' and liberado_em >= ${mes.inicio.toISOString()}::timestamptz
					and liberado_em < ${mes.fim.toISOString()}::timestamptz and do_corretor)::int as "recuperadosNoMes",
				count(*) filter (where estado = 'RECUPERADO' and do_corretor)::int as "recuperados",
				count(*) filter (where estado in ('CONTATO_REALIZADO', 'EM_AVALIACAO', 'RECUPERADO', 'SEM_POSSIBILIDADE')
					and do_corretor)::int as "contatados"
			from linhas
		`)
	).rows
	const numero = (chave: string) => Number(n?.[chave] ?? 0)

	const { rows: corretores } = await db.execute<{ id: string; nome: string }>(sql`
		select u.id, u.nome
		from usuario u
		where (u.papel = 'CORRETOR' and u.ativo)
			-- task 118: a gerente com carteira entra só quando é responsável de lead na fila
			or (u.papel in ('CORRETOR', ${sql.join(
				GERENTE_NO_BANCO.map(p => sql`${p}`),
				sql`, `,
			)}) and exists (
				select 1 from lead l left join cliente c on c.id = l.cliente_id
				where ${responsavel} = u.id and ${NA_FILA_DO_GERENTE}
			))
		order by u.nome, u.id
	`)

	/** A gerente que pede, quando ativa (task 118). */
	const {
		rows: [voce],
	} = await db.execute<{ id: string; nome: string; email: string }>(sql`
		select u.id, u.nome, u.email from usuario u
		where u.id = ${gerenteId} and u.papel in (${sql.join(
			GERENTE_NO_BANCO.map(p => sql`${p}`),
			sql`, `,
		)}) and u.ativo
	`)

	/**
	 * Para quem o Gerente envia (task 63): o corretor ativo e a outra gerente ativa, o que o `EnviarLead` aceita (a
	 * outra aceita no modo corretor, pendência `118-envio-a-outra-gerente`). A própria é o `voce`.
	 */
	const { rows: paraEnviar } = await db.execute<{ id: string; nome: string; email: string }>(sql`
		select u.id, u.nome, u.email from usuario u
		where u.ativo and u.id <> ${gerenteId} and (u.papel = 'CORRETOR' or u.papel in (${sql.join(
			GERENTE_NO_BANCO.map(p => sql`${p}`),
			sql`, `,
		)}))
		order by u.nome, u.id
	`)

	/** Os envios de outra gerente esperando o aceite dela, o que vence primeiro antes: a A02 diz onde aceitar. */
	const { rows: paraVoce } = await db.execute<{ expira_em: Date | string }>(sql`
		select e.expira_em from envio_de_lead e
			join lead l on l.id = e.lead_id
			left join cliente c on c.id = l.cliente_id
		where e.corretor_id = ${gerenteId} and ${envioAguardando(agora)} and ${LEAD_NA_FILA_DO_GERENTE}
		order by e.expira_em asc, e.id asc
	`)

	/** Para quem o Gerente pode delegar a triagem (task 62): o correspondente ativo, como o `DelegarTriagem` exige. */
	const { rows: correspondentes } = await db.execute<{ id: string; nome: string }>(sql`
		select u.id, u.nome from usuario u
		where u.papel = 'CORRESPONDENTE' and u.ativo
		order by u.nome, u.id
	`)

	/**
	 * Quem o forçar e o "fazer no lugar" avisam em cada linha, pela conta da derivação (revisão da #441): a página tem
	 * no máximo 10 leads.
	 */
	const avisados = await Promise.all(
		rows.map(l =>
			avisadosPelaGerente(
				{ entidade: 'lead', entidadeId: l.id, clienteId: l.cliente_id },
				gerenteId,
				db as unknown as Transaction,
			),
		),
	)

	return {
		indicadores: {
			naFila: numero('naFila'),
			novosNaSemana: numero('novosNaSemana'),
			contatoPendente: numero('contatoPendente'),
			vencendoOPrazo: numero('vencendoOPrazo'),
			recuperadosNoMes: numero('recuperadosNoMes'),
			recuperadosSobreContatados: numero('contatados')
				? Math.round((100 * numero('recuperados')) / numero('contatados'))
				: 0,
		},
		prazoDeContatoDias: leadSemContatoDias,
		contagem: {
			TODOS: numero('naFila'),
			...(Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, numero(e)])) as Record<EstadoNaFila, number>),
		},
		corretores: corretores.map(c => ({ id: c.id, nome: c.nome })),
		correspondentes: correspondentes.map(c => ({ id: c.id, nome: c.nome })),
		pagina: lida,
		leads: rows.map((l, i) => ({
			id: l.id,
			clienteId: l.cliente_id,
			cliente: l.cliente ?? 'Cliente sem nome',
			cpf: l.cpf ? mascararCpf(l.cpf) : null,
			cpfParaTriar: l.cpf && !triagemEncerrada(l.triagem) ? l.cpf : null,
			corretor: l.corretor,
			corretorId: l.corretor_id,
			motivoDoBloqueio: null,
			esperandoDesdeEm: new Date(l.esperando_desde_em),
			estado: l.estado,
			vencendoOPrazo: Boolean(l.vencendo),
			origem: l.origem,
			envio:
				l.envio_na_linha &&
				l.envio_situacao &&
				l.envio_situacao !== 'ACEITO' &&
				l.envio_corretor &&
				l.envio_expira_em
					? {
							situacao: l.envio_situacao,
							corretor: l.envio_corretor,
							expiraEm: new Date(l.envio_expira_em),
							distribuicao: l.envio_automatico
								? { tentativa: Number(l.envio_tentativa), de: Number(l.tentativas_da_distribuicao) }
								: null,
						}
					: null,
			// o envio da distribuição não barra: a gerente tira o lead dela na hora (decisão de 22/12, review da #439)
			podeEnviar: l.envio_situacao !== 'AGUARDANDO' || Boolean(l.envio_automatico),
			proximoContato: PROXIMO_CONTATO[l.estado],
			podeEncerrar: podeEncerrarSemPossibilidade(l.estado as EstadoLead),
			podeLiberar: podeLiberar(l.estado, l.jornada),
			forcar: {
				...destinosDoForcarDoLead(l.estado as EstadoLead),
				pedemEnvio: [],
				avisados: avisados[i] ?? [],
			},
			porFora: Boolean(l.por_fora),
			podeVincular: l.cliente_id === null && l.envio_situacao !== 'AGUARDANDO',
			mesmoWhatsApp: l.sugestao_id
				? { clienteId: l.sugestao_id, nome: l.sugestao_nome ?? 'Cliente sem nome' }
				: null,
			telefone: l.telefone,
			triagem: l.triagem,
			triagemDescricao: l.triagem_descricao,
			triagemDelegadaA: l.delegada_a_id
				? { id: l.delegada_a_id, nome: l.delegada_a ?? 'Correspondente' }
				: null,
		})),
		paraEnviar: paraEnviar.map(c => ({ id: c.id, nome: c.nome, email: c.email })),
		voce: voce ? { id: voce.id, nome: voce.nome, email: voce.email } : null,
		enviosParaVoce: paraVoce.map(e => new Date(e.expira_em)),
	}
}

/**
 * As consultas da visão geral do Gerente (fase 2D), fora de `DrizzleLeiturasDoHub` como as do corretor,
 * do correspondente e do titular. Os pedidos do titular vêm da mesma fila da A15, recortada aqui,
 * para os dois lugares nunca discordarem sobre o que está vencendo.
 */
export async function visaoGeralDoGerente(
	filaDePedidos: () => Promise<FilaDePedidosLida>,
): Promise<VisaoGeralDoGerenteLida> {
	const [equipe] = (
		await db.execute<VisaoGeralDoGerenteLida['equipe']>(sql`
			select
				(select count(*) from usuario where ativo and papel = 'CORRETOR')::int as "corretoresAtivos",
				(select count(*) from usuario where ativo and papel = 'CORRESPONDENTE')::int as "correspondentesAtivos",
				-- A mesma régua da Equipe (A11), que mostra o convite vencido para o Gerente reenviar (review da #83).
				(select count(*) from convite where aceito_em is null)::int as "convitesPendentes"
		`)
	).rows

	const liberacoes = (
		await db.execute<VisaoGeralDoGerenteLida['liberacoes'][number]>(sql`
			select s.id, s.negociacao_id as "negociacaoId", coalesce(c.nome, 'Cliente sem nome') as cliente,
				u.nome as solicitante, s.motivo, s.created_at as "criadaEm"
			from solicitacao s
			join negociacao n on n.id = s.negociacao_id
			join cliente c on c.id = n.cliente_id
			join usuario u on u.id = s.solicitante_id
			where s.tipo = 'LIBERACAO_DE_ACESSO' and s.estado = 'PENDENTE'
			order by s.created_at
		`)
	).rows

	/**
	 * O aviso mais recente de cada negociação que ainda está em contrato assinado, se o Gerente ainda não
	 * manteve a venda depois dele (task 35, `avisoPendente`): um aviso novo do corretor volta a aparecer.
	 */
	const desistencias = (
		await db.execute<VisaoGeralDoGerenteLida['desistencias'][number]>(sql`
			select n.id as "negociacaoId", coalesce(c.nome, 'Cliente sem nome') as cliente,
				u.nome as corretor, aviso.motivo, aviso.em as "avisadaEm"
			from negociacao n
			join cliente c on c.id = n.cliente_id
			join usuario u on u.id = n.corretor_id
			cross join lateral (${avisoPendente(sql`n.id`)}) aviso
			where n.etapa = 'CONTRATO_ASSINADO'
		`)
	).rows.sort((a, b) => new Date(a.avisadaEm).getTime() - new Date(b.avisadaEm).getTime())

	const { pedidos } = await filaDePedidos()
	return {
		equipe: equipe ?? { corretoresAtivos: 0, correspondentesAtivos: 0, convitesPendentes: 0 },
		liberacoes: liberacoes.map(l => ({ ...l, criadaEm: new Date(l.criadaEm) })),
		desistencias: desistencias.map(d => ({ ...d, avisadaEm: new Date(d.avisadaEm) })),
		pedidosDoTitular: pedidos.filter(p => p.diasRestantes !== null && p.diasRestantes <= URGENTE_EM_DIAS),
	}
}

/**
 * Os leads cuja triagem o Gerente delegou a este correspondente (task 62), a delegação mais antiga
 * primeiro. Na régua da A02: o lead que saiu da fila do Gerente sai daqui também. O CPF vai inteiro, só
 * para o delegado: é com ele que o correspondente olha o nome.
 */
export async function triagensDoCorrespondente(correspondenteId: string): Promise<TriagemDelegadaLida[]> {
	const { rows } = await db.execute<{
		id: string
		nome: string | null
		cpf: string | null
		telefone: string | null
		origem: OrigemDoLead | null
		delegada_em: string
		triagem: TriagemDoLead | null
	}>(sql`
		select l.id, coalesce(c.nome, l.nome) as nome, c.cpf, coalesce(c.telefone, l.telefone) as telefone,
			l.origem, l.triagem_delegada_em as delegada_em, l.triagem
		from lead l left join cliente c on c.id = l.cliente_id
		where l.triagem_delegada_a = ${correspondenteId} and ${NA_FILA_DO_GERENTE}
		order by l.triagem_delegada_em asc, l.id asc
		limit ${LINHAS_DA_FILA}
	`)
	return rows.map(l => ({
		id: l.id,
		nome: l.nome ?? 'Cliente sem nome',
		cpf: l.cpf,
		telefone: l.telefone,
		origem: l.origem,
		delegadaEm: new Date(l.delegada_em),
		triagem: l.triagem,
	}))
}

/**
 * O painel de metas e desempenho (task 73, decisão 12 da supertask de 29/09). "Venda" é a negociação
 * com `contrato_assinado_em` no mês civil de Fortaleza (o índice da task 70), contada para o
 * `vendedor_id`: o corretor da negociação na assinatura, que a transferência de carteira e a saída
 * não mudam (decisão do Pablo de 30/09; o `corretor_id` é o dono de hoje). O VGV e a comissão são as
 * somas do que o contrato gravou, sem refazer conta. A cancelada depois do contrato guarda a venda
 * (task 70), mas não é venda: fica de fora. A entregue conta. O contrato ainda sem vendedor (o que a
 * API de antes assinou até o backfill da 0062 rodar de novo) não conta para ninguém, nem no total.
 *
 * Aparece todo corretor ativo, e quem mais tiver venda ou meta no mês: o desativado continua no mês
 * em que vendeu, e a venda de quem trocou de papel não some do total.
 */
export async function desempenhoDosCorretores(mesLido: string): Promise<DesempenhoDosCorretoresLido> {
	const mes = Mes.de(mesLido)
	const { inicio, fim } = mes.intervalo()
	const { rows } = await db.execute<{
		id: string
		nome: string
		ativo: boolean
		recebe_meta: boolean
		meta: number | null
		vendas: number
		vgv: string
		comissao: string
		vendas_sem_comissao: number
	}>(sql`
		with vendas as (
			select n.vendedor_id, count(*)::int as vendas, sum(n.vgv) as vgv, sum(n.comissao) as comissao,
				count(*) filter (where n.comissao is null)::int as vendas_sem_comissao
			from negociacao n
			where n.contrato_assinado_em >= ${inicio.toISOString()}::timestamptz
				and n.contrato_assinado_em < ${fim.toISOString()}::timestamptz
				and n.etapa <> 'CANCELADA'
				and n.vendedor_id is not null
			group by n.vendedor_id
		)
		select u.id, u.nome, u.ativo, (u.papel = 'CORRETOR') as recebe_meta, m.quantidade as meta, coalesce(v.vendas, 0) as vendas,
			coalesce(v.vgv, 0)::numeric(14, 2)::text as vgv,
			coalesce(v.comissao, 0)::numeric(14, 2)::text as comissao,
			coalesce(v.vendas_sem_comissao, 0) as vendas_sem_comissao
		from usuario u
			left join vendas v on v.vendedor_id = u.id
			left join meta_de_venda m on m.corretor_id = u.id and m.mes = ${mes.texto}
		where (u.papel = 'CORRETOR' and u.ativo) or v.vendedor_id is not null or m.corretor_id is not null
		order by coalesce(v.vendas, 0) desc, u.nome, u.id
	`)
	const corretores: DesempenhoDoCorretorLido[] = rows.map(r => ({
		id: r.id,
		nome: r.nome,
		ativo: r.ativo,
		recebeMeta: r.recebe_meta,
		meta: r.meta,
		vendas: r.vendas,
		vgv: r.vgv,
		comissao: r.comissao,
		vendasSemComissao: r.vendas_sem_comissao,
	}))

	// Os totais também no banco: somar texto decimal no JS seria ponto flutuante.
	const [totais] = (
		await db.execute<{ vgv: string; comissao: string }>(sql`
			select coalesce(sum(n.vgv), 0)::numeric(14, 2)::text as vgv,
				coalesce(sum(n.comissao), 0)::numeric(14, 2)::text as comissao
			from negociacao n
			where n.contrato_assinado_em >= ${inicio.toISOString()}::timestamptz
				and n.contrato_assinado_em < ${fim.toISOString()}::timestamptz
				and n.etapa <> 'CANCELADA'
				and n.vendedor_id is not null
		`)
	).rows
	const soma = (campo: 'vendas' | 'vendasSemComissao') => corretores.reduce((t, c) => t + c[campo], 0)
	return {
		mes: mes.texto,
		totais: {
			meta: corretores.reduce((t, c) => t + (c.meta ?? 0), 0),
			vendas: soma('vendas'),
			vgv: totais?.vgv ?? '0.00',
			comissao: totais?.comissao ?? '0.00',
			vendasSemComissao: soma('vendasSemComissao'),
		},
		corretores,
	}
}

import { TipoRenda } from '@cliente/enums'
import { exigencias } from '@documento/objects'
import { destinosDoForcar } from '@financiamento/entities'
import {
	type Banco,
	ETAPAS_ENCERRADAS_PROCESSO,
	type EtapaProcesso,
	NOME_DO_BANCO,
} from '@financiamento/enums'
import { simulacaoPedeNova } from '@financiamento/usecases/simulacaoPedeNova'
import { mesCivil } from '@hub/objects'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import { alvoDescrito } from '@shared/db/alvoNoSql'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { avisadosPelaGerente } from '@shared/notificacao/regras'
import type { Transaction } from '@shared/types/UnitOfWork'
import { type SQL, sql } from 'drizzle-orm'
import { anotacoesDaNegociacao } from './DrizzleAnotacoes'
import { financeiroDaNegociacao } from './DrizzleLeiturasDoFinanceiro'
import {
	type AcaoDoProcesso,
	type AssinaturaLida,
	type CreditoLido,
	type DisponibilidadeLida,
	type DocumentoEmRevisaoLido,
	ETAPAS_DO_PROCESSO,
	type EtapaDoProcessoLida,
	type ProcessoDoCorrespondenteLido,
	type SimulacaoLida,
	type SituacaoDeDocumentoLida,
	type SituacaoDoCorrespondente,
	type VisaoGeralDoCorrespondenteLida,
} from './LeiturasDoHub'

/**
 * As consultas das telas do correspondente (C01–C07), fora de `DrizzleLeiturasDoHub` só para
 * o arquivo caber na cabeça: o token continua um só, e a classe delega para cá. Toda consulta
 * recebe o id dele e recorta por `negociacao.correspondente_id` — o que não é dele volta
 * vazio ou null, nunca "proibido" (ver a spec: 403 diria que o cliente existe).
 */

const DIA_MS = 24 * 60 * 60 * 1000
/** "Paradas há mais de 3 dias" do indicador de pendências da C01. */
const PENDENCIA_PARADA_MS = 3 * DIA_MS
/** A C01 mostra as seis primeiras; o resto fica atrás do "Ver todos", que é a A07 recortada. */
const LINHAS_DA_VISAO_GERAL = 6

/** As etapas em que a negociação não está mais ativa, para o recorte do onboarding. */
const ENCERRADAS = sql.raw(ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', '))

/** `db.execute` cru devolve timestamp como texto; o builder do Drizzle devolveria Date. */
const data = (valor: Date | string | null | undefined): Date | null => (valor ? new Date(valor) : null)

type Etapa = (typeof ETAPAS_DO_PROCESSO)[number]

/**
 * Quantos documentos de cada tipo a C02 mostra: as vagas que a regra das levas pede, com a renda
 * que pede mais (formal e informal). Tipo fora da regra tem uma vaga. Vira um `case` no SQL.
 */
const VAGAS_POR_TIPO = (() => {
	const quemMaisPede = { renda: TipoRenda.FORMAL_E_INFORMAL, estadoCivil: null }
	const vagas = [...exigencias('PRIMEIRA', quemMaisPede), ...exigencias('SEGUNDA', quemMaisPede)]
		.filter(e => e.quantidade > 1)
		.map(e => `when '${e.tipo}' then ${e.quantidade}`)
	return sql.raw(vagas.length ? `(case d.tipo ${vagas.join(' ')} else 1 end)` : '1')
})()

/**
 * A análise de crédito do processo (task 65), com o nome de quem registrou; null antes dela e no
 * processo aberto antes da task. Compartilhada pela C02 e pelo painel do financiamento da B08/A06.
 */
export async function creditoDoProcesso(id: string): Promise<CreditoLido | null> {
	const [c] = (
		await db.execute<{
			resultado: CreditoLido['resultado'] | null
			condicao: string | null
			em: string | Date | null
			por: string | null
			descricao: string | null
			tem_print: boolean
		}>(sql`
			select p.credito_resultado as resultado, p.credito_condicao as condicao, p.credito_em as em, u.nome as por,
				p.credito_descricao as descricao, p.credito_print_chave is not null as tem_print
			from processo_caixa p left join usuario u on u.id = p.credito_por
			where p.id = ${id}
		`)
	).rows
	if (!c?.resultado || !c.em) return null
	return {
		resultado: c.resultado,
		condicao: c.condicao,
		em: data(c.em) as Date,
		por: c.por ?? '—',
		descricao: c.descricao,
		temPrint: c.tem_print,
	}
}

/**
 * Os marcos da etapa de assinatura (task 03), compartilhados pela C02 e pela B08: quando cada um
 * aconteceu, quem liberou o formulário e se a renda do cliente pede a entrevista.
 */
export async function assinaturaDoProcesso(id: string): Promise<AssinaturaLida> {
	const [a] = (
		await db.execute<{
			aceite_em: string | Date | null
			formulario_em: string | Date | null
			formulario_por: string | null
			entrevista_em: string | Date | null
			assinado_em: string | Date | null
			assinado_com_arquivo: boolean | null
			pede_entrevista: boolean | null
		}>(sql`
			select p.aceite_em, p.formulario_em, u.nome as formulario_por, p.entrevista_em, p.assinado_em,
				p.assinado_chave is not null as assinado_com_arquivo,
				c.renda_tipo in ('INFORMAL', 'FORMAL_E_INFORMAL') as pede_entrevista
			from processo_caixa p
				join negociacao n on n.id = p.negociacao_id
				join cliente c on c.id = n.cliente_id
				left join usuario u on u.id = p.formulario_por
			where p.id = ${id}
		`)
	).rows
	return {
		aceiteEm: data(a?.aceite_em ?? null),
		formularioEm: data(a?.formulario_em ?? null),
		formularioPor: a?.formulario_por ?? null,
		entrevistaEm: data(a?.entrevista_em ?? null),
		assinadoEm: data(a?.assinado_em ?? null),
		assinadoComArquivo: a?.assinado_com_arquivo === true,
		pedeEntrevista: a?.pede_entrevista === true,
	}
}

/**
 * O PDF assinado que o corretor subiu (task 88): o correspondente o baixa para mandar ao banco, e a ação
 * vale em qualquer etapa (o reenvio depois de uma inconformidade também pode pedir o arquivo).
 */
export function comOAssinado(acoes: AcaoDoProcesso[], m: AssinaturaLida): AcaoDoProcesso[] {
	return m.assinadoComArquivo ? [...acoes, 'BAIXAR_ASSINADO'] : acoes
}

/**
 * O que a C02 oferece aguardando assinatura (task 03), pela regra de `ProcessoCaixa`: liberar (ou
 * trocar) o formulário até o assinado chegar, registrar o assinado depois da liberação, e o envio só
 * com o assinado — ou no processo de antes da task, sem aceite gravado, que a trava não alcança.
 * A volta à simulação cabe sempre (decisão 1 de 29/09), mas desde a task 87 (08/10) é o "Refazer
 * simulação", com motivo (`ProcessoCaixa.refazerSimulacao`), e não mais o "Cadastrar nova simulação".
 */
export function acoesDaAssinatura(m: AssinaturaLida): AcaoDoProcesso[] {
	const acoes: AcaoDoProcesso[] = []
	if (!m.assinadoEm) acoes.push('LIBERAR_FORMULARIO')
	if (m.formularioEm && !m.assinadoEm) acoes.push('REGISTRAR_ASSINADO_RECEBIDO')
	if (m.assinadoEm || !m.aceiteEm) acoes.push('REGISTRAR_ENVIO')
	acoes.push('REFAZER_SIMULACAO')
	return acoes
}

/**
 * As etapas com a data de cada uma pela trilha — a primeira vez que a auditoria viu o
 * processo nela; a de documentos recebidos é a abertura. Compartilhada pela C02 e pela B08.
 *
 * `naEtapaDesdeEm` é desde quando o processo está na etapa atual: o começo da sequência mais
 * recente de eventos da trilha nessa etapa. O `atualizado_em` não serve: o "Corrigido" do
 * corretor, outra inconformidade ou uma simulação nova o tocam sem mudar a etapa, e a C02 voltava
 * a contar do zero. Um vaivém (inconforme, reenviado, inconforme de novo) conta da volta. Sem
 * trilha na etapa, é null e quem chama põe a reserva.
 *
 * A trilha é lida uma vez só, evento a evento, e as duas coisas saem dela: uma ida ao banco em vez
 * de duas (review da #131). A leitura vai pelo `evento_auditoria_entidade_idx` (task 32).
 */
export async function etapasDoProcesso(
	id: string,
	etapaAtual: string,
	criadoEm: Date | string,
	creditoEm: Date | null = null,
): Promise<{ etapas: EtapaDoProcessoLida[]; quando: Map<string, Date | null>; naEtapaDesdeEm: Date | null }> {
	// Do mais recente para o mais antigo; `tem_etapa` separa o evento sem etapa (um sinal) do que
	// tem a chave com valor nulo, que quebra a sequência como antes.
	const trilha = (
		await db.execute<{
			etapa: string | null
			tem_etapa: boolean
			em: string | Date
			acao: string
			direcao: string | null
			puladas: string[] | null
		}>(sql`
			select dados ->> 'etapa' as etapa, dados ? 'etapa' as tem_etapa, em, acao,
				dados ->> 'direcao' as direcao, dados -> 'puladas' as puladas
			from evento_auditoria
			where entidade = 'processo_caixa' and entidade_id = ${id}
			order by em desc, id desc
		`)
	).rows

	/**
	 * As etapas que a gerente pulou no "Avançar para…" (pedido da Jhulyenne, 21/12), com a hora do forçar: feitas por
	 * fora, registradas por ela. A volta que veio depois desfaz o pulo; a etapa que um evento registrou depois deixa de
	 * ser por fora (a trilha a viu). Da mais antiga para a mais recente.
	 */
	const porFora = new Map<string, Date>()
	for (const evento of [...trilha].reverse()) {
		if (evento.acao !== 'forcar_etapa') continue
		const em = data(evento.em)
		if (evento.direcao === 'VOLTAR') {
			for (const etapa of evento.puladas ?? []) porFora.delete(etapa)
			continue
		}
		if (em) for (const etapa of evento.puladas ?? []) porFora.set(etapa, em)
	}

	// A primeira e a última vez que a trilha viu cada etapa.
	const marcos = new Map<string, { em: Date; ultima: Date }>()
	for (const evento of trilha) {
		const em = data(evento.em)
		if (evento.etapa === null || !em) continue
		const marco = marcos.get(evento.etapa)
		if (!marco) marcos.set(evento.etapa, { em, ultima: em })
		else if (em < marco.em) marco.em = em
	}
	const quando = new Map<string, Date | null>([...marcos].map(([etapa, m]) => [etapa, m.em]))
	quando.set('DOCUMENTOS_RECEBIDOS', data(criadoEm))
	// A análise de crédito tem a data dela no processo: o evento do não aprovado leva a etapa terminal.
	if (creditoEm) quando.set('ANALISE_CREDITO', creditoEm)

	let naEtapaDesdeEm: Date | null = null
	for (const evento of trilha) {
		if (!evento.tem_etapa) continue
		if (evento.etapa !== etapaAtual) break
		naEtapaDesdeEm = data(evento.em)
	}

	/**
	 * A última etapa da linha é a conformidade. "Não está em conformidade" (`INCONFORME`) fica nela
	 * como atual, não feita. Cancelado não é passo da linha: pode vir de qualquer etapa viva, então a
	 * linha para na etapa do evento mais recente da trilha. Sem nada na trilha, fica em documentos
	 * recebidos, que é a abertura.
	 */
	const ultimaDaTrilha = (): Etapa => {
		let mais: { etapa: Etapa; em: number } | null = null
		for (const [nome, m] of marcos) {
			const etapa = ETAPAS_DO_PROCESSO.find(e => e === nome)
			const em = m.ultima.getTime()
			if (etapa && (!mais || em > mais.em)) mais = { etapa, em }
		}
		return mais?.etapa ?? 'DOCUMENTOS_RECEBIDOS'
	}
	/**
	 * O crédito não aprovado para a linha na análise de crédito, como atual (como o inconforme na
	 * conformidade): o resultado vem no complemento.
	 */
	const naLinha =
		etapaAtual === 'INCONFORME'
			? 'CONFORME'
			: etapaAtual === 'CREDITO_NAO_APROVADO'
				? 'ANALISE_CREDITO'
				: etapaAtual === 'CANCELADO'
					? ultimaDaTrilha()
					: etapaAtual
	const atual = Math.max(0, ETAPAS_DO_PROCESSO.indexOf(naLinha as Etapa))
	const fim = ETAPAS_DO_PROCESSO.length - 1
	const conforme = etapaAtual === 'CONFORME'
	/**
	 * O processo aberto antes da task 65 passou dos documentos à simulação sem análise de crédito: a
	 * etapa fica como não alcançada, sem data, e não como feita — como o contato pulado da jornada.
	 */
	const pulada = (etapa: Etapa, i: number) => etapa === 'ANALISE_CREDITO' && i < atual && !creditoEm
	const feitaPorFora = (etapa: Etapa, i: number) => i < atual && porFora.has(etapa) && !quando.get(etapa)
	const etapas = ETAPAS_DO_PROCESSO.map((etapa, i) => ({
		etapa,
		estado: (pulada(etapa, i) && !feitaPorFora(etapa, i)
			? 'futuro'
			: i < atual || (i === atual && i === fim && conforme)
				? 'feito'
				: i === atual
					? 'atual'
					: 'futuro') as 'feito' | 'atual' | 'futuro',
		em: feitaPorFora(etapa, i)
			? (porFora.get(etapa) ?? null)
			: i <= atual && !pulada(etapa, i)
				? (quando.get(etapa) ?? null)
				: null,
		...(feitaPorFora(etapa, i) ? { porFora: true } : {}),
	}))
	return { etapas, quando, naEtapaDesdeEm }
}

/**
 * O que a gerente faz na C02 no lugar do corretor (pedido da Jhulyenne, 21/12), pelas mesmas regras dos usecases:
 * o aceite com a simulação que ainda vale (`registrarAceite` e `simulacaoPedeNova`: depois do "Refazer simulação" ou da
 * volta à simulação, só com uma nova, segunda revisão da #441), a entrevista só em renda informal e uma vez
 * (`registrarEntrevista`), o contrato com o processo em conformidade e a negociação ainda no financiamento
 * (`RegistrarContratoAssinado`) e o "Corrigido" com a correção do corretor aberta (`ResolverPendencia`, segunda
 * revisão da #441: com ela aberta, a etapa não muda por nenhum outro caminho).
 */
export function acoesDaGerente(
	etapa: string,
	etapaDaNegociacao: string,
	m: AssinaturaLida,
	simulacaoAceitavel: boolean,
	correcaoAberta = false,
): AcaoDoProcesso[] {
	const acoes: AcaoDoProcesso[] = []
	if (correcaoAberta) acoes.push('MARCAR_CORRIGIDO')
	if (etapa === 'SIMULACAO' && simulacaoAceitavel) acoes.push('REGISTRAR_ACEITE')
	if (etapa === 'AGUARDANDO_ASSINATURA' && m.pedeEntrevista && !m.entrevistaEm)
		acoes.push('REGISTRAR_ENTREVISTA')
	if (etapa === 'CONFORME' && etapaDaNegociacao === 'FINANCIAMENTO_EM_ANDAMENTO')
		acoes.push('REGISTRAR_CONTRATO')
	return acoes
}

/** C01: a ação que cada situação oferece na linha. */
const ACAO_DA_SITUACAO: Record<
	SituacaoDoCorrespondente,
	VisaoGeralDoCorrespondenteLida['processos'][number]['acao']
> = {
	// A análise de crédito é um diálogo da C02: a linha abre o processo.
	ANALISAR_CREDITO: 'ABRIR',
	SIMULAR: 'CADASTRAR_SIMULACAO',
	AGUARDANDO_ASSINATURA: 'ABRIR',
	ENVIAR: 'REGISTRAR_ENVIO',
	EM_ANALISE: 'REGISTRAR_CONFORMIDADE',
	INCONFORME: 'ABRIR',
}

/**
 * C02: o que o processo admite agora, na ordem de `ACOES_DO_PROCESSO`. Sai de `TRANSICOES`
 * (financiamento/entities/ProcessoCaixa.ts) e do que cada usecase de escrita aceita:
 * - a conformidade (em conformidade ou não) só se registra em análise ou já inconforme, e a
 *   conformidade (não a inconformidade) espera a correção aberta do corretor;
 * - a análise de crédito só com os documentos recebidos (task 65);
 * - simulação é registrada depois do crédito aprovado (no crédito aprovado ela avança para
 *   simulação), até o aceite (`etapaAceitaSimulacao`). Aguardando assinatura, se o banco mudou as
 *   condições, a volta é o "Refazer simulação" (task 87; decisão 1 de 29/09), que pede outro aceite;
 * - em simulação, quem age é o corretor (aceite do cliente);
 * - envio só sai de aguardando assinatura, com o formulário assinado recebido (task 03);
 * - `AvancarEtapaBancaria` leva DOCUMENTACAO_ENVIADA → EM_ANALISE, e reenvia o INCONFORME.
 */
const ACOES_DA_ETAPA: Record<string, AcaoDoProcesso[]> = {
	DOCUMENTOS_RECEBIDOS: ['REGISTRAR_ANALISE_DE_CREDITO', 'ANEXOS_DA_ANALISE'],
	ANALISE_CREDITO: ['CADASTRAR_SIMULACAO'],
	SIMULACAO: ['CADASTRAR_SIMULACAO'],
	AGUARDANDO_ASSINATURA: ['REGISTRAR_ENVIO', 'REFAZER_SIMULACAO'],
	DOCUMENTACAO_ENVIADA: ['AVANCAR_ETAPA'],
	EM_ANALISE: ['REGISTRAR_CONFORMIDADE', 'REGISTRAR_INCONFORMIDADE'],
	INCONFORME: ['REGISTRAR_CONFORMIDADE', 'REGISTRAR_INCONFORMIDADE', 'REENVIAR'],
}

export async function visaoGeralDoCorrespondente(
	agora: Date,
	correspondenteId: string,
	empreendimentoId?: string,
): Promise<VisaoGeralDoCorrespondenteLida> {
	const MEUS = sql`
		with meus as (
			select p.id, e.id as empreendimento_id, e.nome as empreendimento, coalesce(c.nome, 'Cliente sem nome') as cliente,
				${alvoDescrito('e', 'u', 'n')} as unidade,
				p.protocolo, p.atualizado_em, p.etapa::text as etapa,
				case p.etapa
					when 'DOCUMENTOS_RECEBIDOS' then 'ANALISAR_CREDITO'
					when 'ANALISE_CREDITO' then 'SIMULAR'
					when 'SIMULACAO' then 'AGUARDANDO_ASSINATURA'
					when 'AGUARDANDO_ASSINATURA' then 'ENVIAR'
					when 'DOCUMENTACAO_ENVIADA' then 'EM_ANALISE'
					else p.etapa::text
				end as situacao
			from processo_caixa p
			join negociacao n on n.id = p.negociacao_id
			join cliente c on c.id = n.cliente_id
			left join unidade u on u.id = n.unidade_id
			join empreendimento e on e.id = n.empreendimento_id
			where p.encerrado_em is null and n.correspondente_id = ${correspondenteId}
		)
	`
	/** O seletor "Todos os empreendimentos" (task 20): recorta indicadores, total e lista. */
	const recorte = empreendimentoId ? sql`where empreendimento_id = ${empreendimentoId}` : sql``
	const [n] = (
		await db.execute<{
			total: number
			analisar: number
			simular: number
			enviar: number
			em_analise: number
			mais_antigo: string | Date | null
			pendencias: number
			paradas: number
		}>(sql`
			${MEUS}
			select
				count(*)::int as total,
				count(*) filter (where situacao = 'ANALISAR_CREDITO')::int as analisar,
				count(*) filter (where situacao = 'SIMULAR')::int as simular,
				count(*) filter (where situacao = 'ENVIAR')::int as enviar,
				count(*) filter (where situacao = 'EM_ANALISE')::int as em_analise,
				min(atualizado_em) filter (where situacao = 'EM_ANALISE') as mais_antigo,
				count(*) filter (where situacao = 'INCONFORME')::int as pendencias,
				count(*) filter (
					where situacao = 'INCONFORME' and atualizado_em < ${new Date(agora.getTime() - PENDENCIA_PARADA_MS)}
				)::int as paradas
			from meus ${recorte}
		`)
	).rows

	// O que espera ele, depois pendência, depois análise, depois o resto; parado há mais tempo primeiro.
	const linhas = (
		await db.execute<{
			id: string
			cliente: string
			unidade: string
			protocolo: string | null
			atualizado_em: string | Date
			etapa: string
			situacao: SituacaoDoCorrespondente
		}>(sql`
			${MEUS}
			select * from meus ${recorte}
			order by
				case situacao when 'ANALISAR_CREDITO' then 0 when 'SIMULAR' then 0 when 'ENVIAR' then 0 when 'INCONFORME' then 1 when 'EM_ANALISE' then 2 else 3 end,
				atualizado_em asc, id
			limit ${LINHAS_DA_VISAO_GERAL}
		`)
	).rows

	// As opções do seletor não encolhem com o filtro: dá para trocar de um empreendimento para outro.
	const empreendimentos = (
		await db.execute<{ id: string; nome: string }>(sql`
			${MEUS}
			select distinct empreendimento_id as id, empreendimento as nome from meus order by nome, id
		`)
	).rows

	// As pré-análises abertas com ele (task 106.5): não dependem do recorte por empreendimento (a pré-análise ainda
	// não tem negociação). Documento do onboarding é o que o cliente mandou pelo app, sem negociação, o mesmo
	// recorte de `fatosDaPreAnalise`.
	const preAnalises = (
		await db.execute<{
			cliente_id: string
			cliente: string
			aberta_em: string | Date
			documentos: { id: string; tipo: string; situacao: SituacaoDeDocumentoLida }[]
		}>(sql`
			select pa.cliente_id, coalesce(c.nome, 'Cliente sem nome') as cliente, pa.aberta_em,
				coalesce((
					select json_agg(json_build_object('id', d.id, 'tipo', d.tipo, 'situacao', d.situacao) order by d.enviado_em, d.id)
					from documento d
					where d.cliente_id = pa.cliente_id and d.negociacao_id is null and d.origem = 'APP'
						and d.situacao = 'AGUARDANDO_REVISAO'
				), '[]'::json) as documentos
			from pre_analise pa
			join cliente c on c.id = pa.cliente_id
			where pa.correspondente_id = ${correspondenteId} and pa.encerrada_em is null
			order by pa.aberta_em, pa.id
		`)
	).rows

	return {
		empreendimentos,
		preAnalises: preAnalises.map(p => ({
			clienteId: p.cliente_id,
			cliente: p.cliente,
			abertaEm: data(p.aberta_em) as Date,
			aguardando: p.documentos.length,
			documentos: p.documentos,
		})),
		indicadores: {
			esperamVoce: { analisar: n?.analisar ?? 0, simular: n?.simular ?? 0, enviar: n?.enviar ?? 0 },
			emAnalise: { total: n?.em_analise ?? 0, maisAntigoDesdeEm: data(n?.mais_antigo) },
			pendencias: { total: n?.pendencias ?? 0, paradasHaMaisDe3Dias: n?.paradas ?? 0 },
		},
		total: n?.total ?? 0,
		processos: linhas.map(l => ({
			id: l.id,
			cliente: l.cliente,
			unidade: l.unidade,
			protocolo: l.protocolo,
			paradoDesdeEm: data(l.atualizado_em) as Date,
			etapa: l.etapa,
			situacao: l.situacao,
			acao: ACAO_DA_SITUACAO[l.situacao],
		})),
	}
}

/** As simulações do processo, a vigente primeiro: a lista da C02 e a das "anteriores" da C04. */
export async function simulacoesDoProcesso(id: string): Promise<SimulacaoLida[]> {
	return (
		await db.execute<{
			id: string
			registrada_em: string | Date
			registrada_por: string
			valor_unidade: string
			renda_considerada: string
			entrada: string
			subsidio: string
			valor_financiado: string
			prazo_meses: number
			parcela_estimada: string
		}>(sql`
			select s.id, s.registrada_em, u.nome as registrada_por, s.valor_unidade::text, s.renda_considerada::text,
				s.entrada::text, s.subsidio::text, s.valor_financiado::text, s.prazo_meses,
				s.parcela_estimada::text
			from simulacao s join usuario u on u.id = s.registrada_por
			where s.processo_id = ${id}
			order by s.registrada_em desc, s.id desc
		`)
	).rows.map((s, i) => ({
		id: s.id,
		registradaEm: data(s.registrada_em) as Date,
		registradaPor: s.registrada_por,
		valorUnidade: s.valor_unidade,
		rendaConsiderada: s.renda_considerada,
		entrada: s.entrada,
		subsidio: s.subsidio,
		valorFinanciado: s.valor_financiado,
		prazoMeses: Number(s.prazo_meses),
		parcelaEstimada: s.parcela_estimada,
		vigente: i === 0,
	}))
}

/**
 * A C02. `correspondenteId` nulo é a gerente (pedido da Jhulyenne, 21/12): lê o processo de qualquer correspondente, e
 * o sem correspondente, com as ações que ela faz no lugar do corretor e os destinos do "Avançar para…". `leitorId` é
 * quem lê, para o "cancelar pedido" de quem pediu (task 97); sem ele, o correspondente.
 */
export async function processoDoCorrespondente(
	id: string,
	correspondenteId: string | null,
	leitorId: string | undefined = correspondenteId ?? undefined,
): Promise<ProcessoDoCorrespondenteLido | null> {
	const daGerente = correspondenteId === null
	const [p] = (
		await db.execute<{
			id: string
			cliente_id: string
			cliente: string
			protocolo: string | null
			enviado_em: string | Date | null
			banco: string | null
			etapa: string
			atualizado_em: string | Date
			criado_em: string | Date
			credito_em: string | Date | null
			unidade: string
			corretor: string
			cliente_whatsapp: string | null
			corretor_whatsapp: string | null
			negociacao_id: string
			negociacao_ativa: boolean
			negociacao_etapa: string
			correspondente_id: string | null
			correspondente_nome: string | null
		}>(sql`
			select p.id, c.id as cliente_id, coalesce(c.nome, 'Cliente sem nome') as cliente, p.protocolo,
				c.telefone as cliente_whatsapp, cor.whatsapp as corretor_whatsapp,
				n.id as negociacao_id, n.etapa not in (${ENCERRADAS}) as negociacao_ativa, n.etapa::text as negociacao_etapa,
				p.enviado_em, p.banco, p.etapa::text as etapa, p.atualizado_em, p.criado_em, p.credito_em,
				${alvoDescrito('e', 'u', 'n')} as unidade,
				cor.nome as corretor, n.correspondente_id, resp.nome as correspondente_nome
			from processo_caixa p
			join negociacao n on n.id = p.negociacao_id
			join cliente c on c.id = n.cliente_id
			left join unidade u on u.id = n.unidade_id
			join empreendimento e on e.id = n.empreendimento_id
			join usuario cor on cor.id = n.corretor_id
			left join usuario resp on resp.id = n.correspondente_id
			where p.id = ${id}${daGerente ? sql`` : sql` and n.correspondente_id = ${correspondenteId}`}
		`)
	).rows
	if (!p) return null

	/**
	 * Os documentos que este processo mostra: os da negociação dele e, com ela ativa, os do
	 * onboarding do cliente — o mesmo recorte de `AcessoAoDocumento`. Documento de outra negociação
	 * do mesmo cliente não é deste processo, e a C03 nem o abriria.
	 */
	const doProcesso = sql`(d.negociacao_id = ${p.negociacao_id}${
		p.negociacao_ativa ? sql` or d.negociacao_id is null` : sql``
	})`

	const { etapas, quando, naEtapaDesdeEm } = await etapasDoProcesso(
		p.id,
		p.etapa,
		p.criado_em,
		data(p.credito_em),
	)

	const simulacoes = await simulacoesDoProcesso(id)

	const retornos = (
		await db.execute<{
			id: string
			tipo: ProcessoDoCorrespondenteLido['retornos'][number]['tipo']
			abre_pendencia: boolean
			descricao: string
			recebido_em: string | Date
			resolvido_em: string | Date | null
		}>(sql`
			select id, tipo, abre_pendencia, descricao, recebido_em, resolvido_em from retorno_caixa
			where processo_id = ${id}
			order by recebido_em desc, id
		`)
	).rows.map(r => ({
		id: r.id,
		tipo: r.tipo,
		abrePendencia: r.abre_pendencia,
		descricao: r.descricao,
		recebidoEm: data(r.recebido_em) as Date,
		resolvidoEm: data(r.resolvido_em),
	}))

	/**
	 * Todo documento vivo, e o devolvido só na vaga que nenhum vivo ocupa (`VAGAS_POR_TIPO`: dois
	 * contracheques para a renda formal, um do resto), como na checklist da B09. Vivo que passa das
	 * vagas (os quatro contracheques do onboarding) aparece também: escondido, ninguém o revisaria.
	 * Entre iguais, o mais recente. `order by tipo` num enum do Postgres é a ordem do enum.
	 *
	 * Só entram as situações que a C02 sabe mostrar (`SituacaoDeDocumentoLida`): o envio que não
	 * terminou (`ENVIANDO`) e o que a varredura recolheu (`ABANDONADO`) não chegaram. O abandonado
	 * numa vaga livre derrubava a leitura inteira na validação da saída.
	 *
	 * **A etapa "Documentos recebidos" conta esta mesma lista** (task 54): contava todo arquivo fora
	 * do `ENVIANDO`, o devolvido já reenviado e o abandonado inclusive, e dizia "8 arquivos
	 * anexados" com a aba dizendo 7.
	 */
	const lista = (
		await db.execute<{
			id: string
			tipo: string
			situacao: SituacaoDeDocumentoLida
			enviado_em: string | Date
			anexado_por: string | null
			nome: string | null
		}>(sql`
			select d.id, d.tipo, d.situacao, d.enviado_em, a.nome as anexado_por, d.nome from (
				select d.id, d.tipo, d.situacao, d.enviado_em, d.tentativa, d.anexado_por,
					d.nome_personalizado as nome,
					d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO') as vivo,
					row_number() over (
						-- o personalizado (task 89) tem uma vaga por pedido, não por tipo
						partition by coalesce(d.personalizado_id::text, d.tipo::text)
						order by d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO') desc, d.enviado_em desc, d.tentativa desc
					) as ordem
				from documento d
				where d.cliente_id = ${p.cliente_id}
					and d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO')
					and ${doProcesso}
			) d
				left join usuario a on a.id = d.anexado_por
			where d.vivo or d.ordem <= ${VAGAS_POR_TIPO}
			order by d.tipo, d.vivo desc, d.enviado_em desc, d.tentativa desc
		`)
	).rows.map(d => ({
		id: d.id,
		tipo: d.tipo,
		situacao: d.situacao,
		enviadoEm: data(d.enviado_em) as Date,
		anexadoPor: d.anexado_por,
		nome: d.nome,
	}))
	const documentos = lista.map(({ anexadoPor: _, ...documento }) => documento)
	/**
	 * Os pedidos de documento personalizado (task 89) desta negociação que ninguém anexou: sem arquivo
	 * nenhum, ou só com envios que não terminaram. O devolvido já aparece na lista acima.
	 */
	const pedidos = (
		await db.execute<{
			id: string
			nome: string
			descricao: string
			criado_em: string | Date
			pedido_por: string | null
			pode_cancelar: boolean
		}>(sql`
			select v.id, v.nome, v.descricao, v.created_at as criado_em, u.nome as pedido_por,
				-- task 97: quem pediu cancela enquanto nenhum documento aponta para a vaga, nem um envio parado
				(v.criado_por = ${leitorId ?? null} and ${p.negociacao_ativa}::boolean
					and not exists (select 1 from documento d where d.personalizado_id = v.id)) as pode_cancelar
			from documento_personalizado v
				left join usuario u on u.id = v.criado_por
			where v.negociacao_id = ${p.negociacao_id}
				and not exists (
					select 1 from documento d
					where d.personalizado_id = v.id and d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO')
				)
			order by v.created_at, v.id
		`)
	).rows.map(v => ({
		id: v.id,
		nome: v.nome,
		descricao: v.descricao,
		pedidoEm: data(v.criado_em) as Date,
		pedidoPor: v.pedido_por,
		podeCancelar: v.pode_cancelar,
	}))
	/** Quem anexou o documento mais recente da lista; nulo quando ele veio do app. */
	const maisRecente = lista.reduce<(typeof lista)[number] | null>(
		(atual, d) => (!atual || d.enviadoEm > atual.enviadoEm ? d : atual),
		null,
	)

	const vigente = simulacoes[0]
	const assinatura = await assinaturaDoProcesso(p.id)
	// a do processo vivo, como o "Corrigido" da B08: a que a conformidade atropelou antes da recusa fica no CONFORME
	const correcaoAberta =
		!ETAPAS_ENCERRADAS_PROCESSO.has(p.etapa as EtapaProcesso) &&
		retornos.some(r => r.abrePendencia && !r.resolvidoEm)
	// o aceite da gerente só com a simulação que ainda vale (segunda revisão da #441): a mesma conta do usecase
	const simulacaoAceitavel =
		daGerente &&
		p.etapa === 'SIMULACAO' &&
		simulacoes.length > 0 &&
		!(await simulacaoPedeNova(p.id, db as unknown as Transaction))
	return {
		processo: {
			id: p.id,
			cliente: p.cliente,
			protocolo: p.protocolo,
			etapa: p.etapa,
			naEtapaDesdeEm: naEtapaDesdeEm ?? (data(p.atualizado_em) as Date),
			unidade: p.unidade,
			corretor: p.corretor,
			clienteWhatsapp: p.cliente_whatsapp,
			corretorWhatsapp: p.corretor_whatsapp,
		},
		contagem: { documentos: documentos.length, simulacoes: simulacoes.length, retornos: retornos.length },
		etapas,
		complemento: {
			documentos: { quantidade: documentos.length, ultimoAnexadoPor: maisRecente?.anexadoPor ?? null },
			simulacao: vigente ? { parcelaEstimada: vigente.parcelaEstimada } : null,
			// task 33: o banco do envio, com o nome que a C02 mostra; nulo antes dele
			envio: {
				protocolo: p.protocolo,
				enviadoEm: data(p.enviado_em),
				banco: p.banco,
				bancoNome: p.banco ? (NOME_DO_BANCO[p.banco as Banco] ?? p.banco) : null,
			},
			analise: {
				desdeEm: quando.get('EM_ANALISE') ?? null,
				ultimoRetornoEm: retornos[0]?.recebidoEm ?? null,
			},
			credito: await creditoDoProcesso(p.id),
			assinatura,
		},
		// Reenviar e a conformidade esperam o corretor terminar as correções que são dele: é a
		// mesma recusa (CORRECAO_EM_ABERTO) de `AvancarEtapaBancaria` e de `ProcessoCaixa.registrarRetorno`.
		acoes: [
			...comOAssinado(
				(p.etapa === 'AGUARDANDO_ASSINATURA'
					? acoesDaAssinatura(assinatura)
					: (ACOES_DA_ETAPA[p.etapa] ?? [])
				).filter(
					acao =>
						(acao !== 'REENVIAR' && acao !== 'REGISTRAR_CONFORMIDADE') ||
						!retornos.some(r => r.abrePendencia && !r.resolvidoEm),
				),
				assinatura,
			),
			...(daGerente && p.negociacao_ativa
				? acoesDaGerente(p.etapa, p.negociacao_etapa, assinatura, simulacaoAceitavel, correcaoAberta)
				: []),
			// o envio feito por fora sem protocolo (revisão da #441): o correspondente ou a gerente completa, também na
			// conformidade aonde o contrato forçado leva (o mesmo de `ProcessoCaixa.faltaProtocolo`)
			...(p.negociacao_ativa &&
			(!ETAPAS_ENCERRADAS_PROCESSO.has(p.etapa as EtapaProcesso) || p.etapa === 'CONFORME') &&
			p.enviado_em !== null &&
			p.protocolo === null
				? (['REGISTRAR_PROTOCOLO'] as const)
				: []),
		],
		...(daGerente ? await daLeituraDaGerente(p, leitorId, correcaoAberta) : {}),
		limiteDeArquivoMb: await limiteDeArquivoVigenteMb(),
		simulacoes,
		retornos,
		documentos,
		pedidos,
		negociacaoId: p.negociacao_id,
		podeAnotar: p.negociacao_ativa,
		// o pedido e o anexo de documento personalizado são só da negociação viva (task 89)
		podePedirDocumento: p.negociacao_ativa,
		anotacoes: await anotacoesDaNegociacao(p.negociacao_id),
		financeiro: await financeiroDoProcesso(p.negociacao_id, p.id),
	}
}

/**
 * O que só a gerente lê na C02 (21/12; revisão da #441): os destinos do forçar, os que pedem o envio feito por fora,
 * quem o forçar avisa de fato, o correspondente da negociação (nulo sem um) e a quem ela pode atribuir o processo.
 * Com a correção do corretor aberta, nenhum destino, e o `bloqueio` diz por quê (segunda revisão da #441): o
 * `ProcessoCaixa.forcarEtapa` recusa todos com `CORRECAO_EM_ABERTO` até ela marcar "Corrigido".
 */
async function daLeituraDaGerente(
	p: {
		id: string
		cliente_id: string
		etapa: string
		protocolo: string | null
		enviado_em: string | Date | null
		negociacao_ativa: boolean
		correspondente_id: string | null
		correspondente_nome: string | null
	},
	leitorId: string | undefined,
	correcaoAberta: boolean,
) {
	const destinos =
		p.negociacao_ativa && !correcaoAberta
			? destinosDoForcar(p.etapa as EtapaProcesso, p.enviado_em !== null)
			: { avancar: [], voltar: [], pedemEnvio: [] }
	const avisados = leitorId
		? await avisadosPelaGerente(
				{ entidade: 'processo_caixa', entidadeId: p.id, clienteId: p.cliente_id },
				leitorId,
				db as unknown as Transaction,
			)
		: []
	const { rows: correspondentes } = await db.execute<{ id: string; nome: string }>(sql`
		select u.id, u.nome from usuario u
		where u.papel = 'CORRESPONDENTE' and u.ativo
		order by u.nome, u.id
	`)
	return {
		forcar: {
			...destinos,
			avisados,
			...(p.negociacao_ativa && correcaoAberta ? { bloqueio: 'CORRECAO_EM_ABERTO' as const } : {}),
		},
		correspondente:
			p.correspondente_id && p.correspondente_nome
				? { id: p.correspondente_id, nome: p.correspondente_nome }
				: null,
		correspondentes: correspondentes.map(c => ({ id: c.id, nome: c.nome })),
	}
}

/** O financeiro da negociação, se foi este processo que o abriu na conformidade (task 68). */
async function financeiroDoProcesso(negociacaoId: string, processoId: string) {
	const lido = await financeiroDaNegociacao(negociacaoId)
	return lido && lido.processoId === processoId ? lido : null
}

export async function documentoEmRevisao(
	id: string,
	correspondenteId: string | null,
): Promise<DocumentoEmRevisaoLido | null> {
	/**
	 * A gerente (`correspondenteId` nulo) revê qualquer documento (revisão da #441): o processo que ela abriu sem
	 * correspondente não tinha quem o revisse, e a análise de crédito recusava com `DOCUMENTOS_NAO_APROVADOS`. O processo
	 * para onde a C03 volta é o da negociação ativa do documento, de qualquer correspondente.
	 */
	const doCorrespondente = (coluna: SQL) =>
		correspondenteId === null ? sql`true` : sql`${coluna} = ${correspondenteId}`
	const [d] = (
		await db.execute<{
			id: string
			tipo: string
			situacao: SituacaoDeDocumentoLida
			cliente: string
			anexado_por: string | null
			origem: 'APP' | 'WHATSAPP'
			enviado_em: string | Date
			tamanho_bytes: number
			nome_arquivo: string
			tentativa: number
			anterior_devolvida_em: string | Date | null
			processo_id: string | null
			nome: string | null
			descricao: string | null
		}>(sql`
			select d.id, d.tipo, d.situacao, coalesce(c.nome, 'Cliente sem nome') as cliente, a.nome as anexado_por,
				d.origem, d.enviado_em, d.tamanho_bytes, d.nome_arquivo,
				d.nome_personalizado as nome, d.descricao_personalizada as descricao,
				-- A tentativa conta as devoluções do mesmo cliente e tipo feitas antes deste documento —
				-- em qualquer par, porque a correção do onboarding volta anexada na negociação (fase 1E).
				(select count(*) from documento ant
					where ant.cliente_id = d.cliente_id and ant.tipo = d.tipo and ant.id <> d.id
					-- o personalizado (task 89) conta só as devoluções da mesma vaga
					and ant.personalizado_id is not distinct from d.personalizado_id
					and ant.situacao = 'DEVOLVIDO'
					and coalesce(ant.revisado_em, ant.created_at) <= d.created_at)::int + 1 as tentativa,
				(select max(coalesce(ant.revisado_em, ant.updated_at)) from documento ant
					where ant.cliente_id = d.cliente_id and ant.tipo = d.tipo and ant.id <> d.id
					and ant.personalizado_id is not distinct from d.personalizado_id
					and ant.situacao = 'DEVOLVIDO'
					and coalesce(ant.revisado_em, ant.created_at) <= d.created_at) as anterior_devolvida_em,
				-- O processo para onde a C03 volta segue o recorte do alcance: o da negociação ativa dele (a do
				-- documento, ou, no onboarding, a do cliente). Pela pré-análise, nenhum (task 106.5); e o processo de
				-- uma negociação dele já encerrada não é para onde voltar.
				(select p.id from processo_caixa p join negociacao n on n.id = p.negociacao_id
					where ${doCorrespondente(sql`n.correspondente_id`)} and n.etapa not in (${ENCERRADAS})
						and (n.id = d.negociacao_id or (d.negociacao_id is null and n.cliente_id = d.cliente_id))
					order by p.criado_em desc limit 1) as processo_id
			from documento d
			join cliente c on c.id = d.cliente_id
			left join usuario a on a.id = d.anexado_por
			where d.id = ${id} and d.situacao <> 'ENVIANDO'
			-- O recorte de AcessoAoDocumento: a negociação do documento é dele, ou, sem negociação
			-- (onboarding), o cliente tem negociação ativa com ele ou a pré-análise aberta dele (task 106.5,
			-- sem processo: processo_id sai nulo). O teste de DocumentoEmRevisao compara com a regra em TS.
			and (
				exists (
					select 1 from negociacao n where n.id = d.negociacao_id and ${doCorrespondente(sql`n.correspondente_id`)}
				)
				or (
					d.negociacao_id is null and exists (
						select 1 from negociacao n
						where n.cliente_id = d.cliente_id and ${doCorrespondente(sql`n.correspondente_id`)}
							and n.etapa not in (${ENCERRADAS})
					)
				)
				or (
					d.negociacao_id is null and exists (
						select 1 from pre_analise pa
						where pa.cliente_id = d.cliente_id and ${doCorrespondente(sql`pa.correspondente_id`)}
							and pa.encerrada_em is null
					)
				)
			)
		`)
	).rows
	if (!d) return null
	return {
		id: d.id,
		tipo: d.tipo,
		situacao: d.situacao,
		cliente: d.cliente,
		anexadoPor: d.anexado_por,
		origem: d.origem,
		enviadoEm: data(d.enviado_em) as Date,
		tamanhoBytes: Number(d.tamanho_bytes),
		nomeArquivo: d.nome_arquivo,
		tentativa: Number(d.tentativa),
		anteriorDevolvidaEm: d.tentativa > 1 ? data(d.anterior_devolvida_em) : null,
		processoId: d.processo_id,
		nome: d.nome,
		descricao: d.descricao,
	}
}

export async function disponibilidade(agora: Date, correspondenteId: string): Promise<DisponibilidadeLida> {
	const mes = mesCivil(agora)
	const carga = (quem: SQL) => sql`(
		select count(*) from processo_caixa p join negociacao n on n.id = p.negociacao_id
		where n.correspondente_id = ${quem} and p.encerrado_em is null
	)::int`
	// Concluído = ficou em conformidade no mês, pela trilha — a técnica dos indicadores da A07.
	// Pela primeira chegada à conformidade (segunda revisão da #441): o contrato e outros eventos depois dela repetem a
	// etapa na trilha, e contariam o processo de novo no mês em que acontecem.
	const concluidos = (quem: SQL) => sql`(
		select count(*) from (
			select min(ev.em) as em from evento_auditoria ev
			join processo_caixa p on p.id = ev.entidade_id
			join negociacao n on n.id = p.negociacao_id
			where ev.entidade = 'processo_caixa' and ev.dados ->> 'etapa' = 'CONFORME' and n.correspondente_id = ${quem}
			group by ev.entidade_id
		) primeira where primeira.em >= ${mes.inicio} and primeira.em < ${mes.fim}
	)::int`

	const [eu] = (
		await db.execute<{ disponivel: boolean; processos: number; concluidos: number }>(sql`
			select u.disponivel, ${carga(sql`u.id`)} as processos, ${concluidos(sql`u.id`)} as concluidos
			from usuario u where u.id = ${correspondenteId}
		`)
	).rows

	const equipe = (
		await db.execute<{ id: string; nome: string; processos: number; concluidos: number }>(sql`
			select u.id, u.nome, ${carga(sql`u.id`)} as processos, ${concluidos(sql`u.id`)} as concluidos
			from usuario u where u.ativo and u.papel = 'CORRESPONDENTE'
			order by processos desc, u.nome
		`)
	).rows

	/**
	 * Tempo de análise: da primeira chegada a EM_ANALISE até o primeiro evento seguinte em
	 * outra etapa, nos processos dele que já saíram. Quem ainda está em análise não entra.
	 */
	const [analise] = (
		await db.execute<{ dias: number | null }>(sql`
			with chegada as (
				select ev.entidade_id, min(ev.em) as em from evento_auditoria ev
				join processo_caixa p on p.id = ev.entidade_id
				join negociacao n on n.id = p.negociacao_id
				where ev.entidade = 'processo_caixa' and ev.dados ->> 'etapa' = 'EM_ANALISE'
				and n.correspondente_id = ${correspondenteId}
				group by ev.entidade_id
			),
			saida as (
				select ch.em as chegou, (
					select min(ev.em) from evento_auditoria ev
					where ev.entidade = 'processo_caixa' and ev.entidade_id = ch.entidade_id
					and ev.em > ch.em and ev.dados ->> 'etapa' <> 'EM_ANALISE'
				) as saiu
				from chegada ch
			)
			select round(avg(extract(epoch from (saiu - chegou)) / 86400))::int as dias
			from saida where saiu is not null
		`)
	).rows

	const processosAtivos = eu?.processos ?? 0
	const maior = Math.max(0, ...equipe.map(e => e.processos))
	return {
		disponivel: eu?.disponivel ?? false,
		processosAtivos,
		// Sem nenhum processo aberto ninguém "tem a maior carga", nem num empate em zero.
		maiorCarga: processosAtivos > 0 && processosAtivos >= maior,
		concluidosNoMes: eu?.concluidos ?? 0,
		mediaConcluidosDaEquipe: equipe.length
			? Math.round(equipe.reduce((soma, e) => soma + e.concluidos, 0) / equipe.length)
			: 0,
		tempoMedioDeAnaliseDias: analise?.dias ?? null,
		equipe: equipe.map(e => ({
			id: e.id,
			nome: e.nome,
			processos: e.processos,
			voce: e.id === correspondenteId,
		})),
	}
}

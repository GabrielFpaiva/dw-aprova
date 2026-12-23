/**
 * Em que coluna da esteira a pessoa está (spec `2026-12-22-task-130-1-esteira-no-computador-design.md`,
 * "A regra da etapa" e "Prazo"). Sem banco: recebe os fatos e o relógio.
 */
import type { EtapaProcesso } from '@financiamento/enums'
import type { EstadoLead } from '@lead/enums'

export const DIA_MS = 86_400_000
export const PRAZO_DA_TRIAGEM_DIAS = 1
export const PRAZO_DA_VISITA_DIAS = 2

export type ColunaDaPessoa = 'TRIAGEM' | 'CORRETOR' | 'VISITA' | 'CREDITO'

export interface PessoaDaEquipe {
	id: string
	nome: string
}

export interface FatosDaPessoa {
	/** `voltouEm`: a volta à fila pela Duda. */
	lead: {
		estado: `${EstadoLead}`
		criadoEm: Date
		atualizadoEm: Date
		voltouEm: Date | null
	} | null
	responsavel: PessoaDaEquipe | null
	/** O de maior `ordem`. `fim`: a resposta, ou o prazo de quem não respondeu. */
	envio: {
		situacao: 'AGUARDANDO' | 'ACEITO' | 'RECUSADO' | 'EXPIRADO'
		corretor: PessoaDaEquipe
		enviadoEm: Date
		expiraEm: Date
		fim: Date
		/** O da distribuição automática: a tentativa e de quantas. Nulo no da gerente. */
		distribuicao: { tentativa: number; de: number } | null
	} | null
	/** A agendada de início mais antigo; sem agendada, a de `criadaEm` mais recente. */
	visita: {
		estado: 'AGENDADA' | 'REALIZADA' | 'NAO_COMPARECEU' | 'CANCELADA'
		criadaEm: Date
		inicioEm: Date
		fimEm: Date
	} | null
	/** A viva antes do contrato; sem ela, a última cancelada, assinada ou não. */
	negociacao: { viva: boolean; criadaEm: Date; movimentoEm: Date } | null
	/** O último processo da negociação acima. `encerradoEm`: no crédito não aprovado, o dia da recusa. */
	processo: { etapa: `${EtapaProcesso}`; movimentoEm: Date; encerradoEm: Date | null } | null
	documentosFaltando: number
	followUp: {
		ativo: boolean
		encerramento: 'SEM_INTERESSE' | 'RETOMOU' | null
		criadoEm: Date
		encerradoEm: Date | null
		retomado: boolean
	} | null
	contratoEm: Date | null
	/** O vínculo do lead da captura ao cliente. */
	vinculadoEm: Date | null
	/** O último registro da equipe, sem as leituras. */
	registroEm: Date
}

export interface PrazosDaEsteira {
	leadSemContatoDias: number
	clienteSemContatoDias: number
	processoParadoDias: number
}

export const MOTIVOS_DO_CARTAO = [
	'CHEGOU',
	'ENVIO_RECUSADO',
	'ENVIO_EXPIRADO',
	'ESPERA_ACEITE',
	'FALAR',
	'COMBINAR_VISITA',
	'REMARCAR_VISITA',
	'NEGOCIACAO_CANCELADA',
	'VISITA_MARCADA',
	'VISITA_SEM_RESULTADO',
	'VISITOU',
	'FALTAM_DOCUMENTOS',
	'PROCESSO',
	'RETOMOU',
] as const
export type MotivoDoCartao = (typeof MOTIVOS_DO_CARTAO)[number]

export interface Posicao {
	coluna: ColunaDaPessoa
	motivo: MotivoDoCartao
	/** O início da espera, para o texto "há N dias" e para a ordem. */
	desde: Date
	/** Quando vence o prazo, para ordenar por atraso; nulo sem prazo. */
	venceEm: Date | null
	/** Passou do prazo. */
	parado: boolean
	/** Visita: o início. Espera do aceite: quando expira. Senão, nulo. */
	quando: Date | null
	/** `documentosFaltando` em FALTAM_DOCUMENTOS; senão nulo. */
	quantidade: number | null
	/** A etapa do processo em PROCESSO; nula sem processo. */
	etapa: `${EtapaProcesso}` | null
	/** Quem recebeu o envio (espera, recusa, expiração); senão o responsável. */
	corretor: PessoaDaEquipe | null
}

/** Depois do contrato só contam os fatos novos; sem visita, envio ou negociação viva, nada recomeçou. */
function desdeOContrato(fatos: FatosDaPessoa): FatosDaPessoa | null {
	const { contratoEm } = fatos
	if (!contratoEm) return fatos
	const visita = fatos.visita && fatos.visita.criadaEm > contratoEm ? fatos.visita : null
	const envio = fatos.envio && fatos.envio.enviadoEm > contratoEm ? fatos.envio : null
	const negociacao = fatos.negociacao && fatos.negociacao.criadaEm > contratoEm ? fatos.negociacao : null
	if (!visita && !envio && !negociacao?.viva) return null
	return {
		...fatos,
		visita,
		envio,
		negociacao,
		processo: negociacao && fatos.processo,
		followUp: fatos.followUp && fatos.followUp.criadoEm > contratoEm ? fatos.followUp : null,
	}
}

/** Follow-up ativo ou encerrado sem interesse, e a pessoa não voltou depois dele. */
function saiuPeloFollowUp({ followUp, visita, envio, vinculadoEm }: FatosDaPessoa): boolean {
	if (!followUp || !(followUp.ativo || followUp.encerramento === 'SEM_INTERESSE')) return false
	const marco = followUp.encerradoEm ?? followUp.criadoEm
	const voltou = [visita?.criadaEm, envio?.enviadoEm, vinculadoEm].some(em => em && em > marco)
	return !followUp.retomado && !voltou
}

/**
 * Com a negociação ainda viva, o crédito foi recusado e a pessoa marcou outra visita depois: quem decide é a visita
 * (Gabriel, 22/12). O RETOMOU registrado depois da visita vale mais que ela.
 */
function visitaDepoisDaRecusa({ negociacao, processo, visita, followUp }: FatosDaPessoa): boolean {
	if (!negociacao?.viva || processo?.etapa !== 'CREDITO_NAO_APROVADO' || !processo.encerradoEm || !visita)
		return false
	const retomouEm = followUp?.encerramento === 'RETOMOU' ? followUp.encerradoEm : null
	return visita.criadaEm > processo.encerradoEm && !(retomouEm && retomouEm > visita.criadaEm)
}

export function classificar(todos: FatosDaPessoa, prazos: PrazosDaEsteira, agora: Date): Posicao | null {
	const fatos = desdeOContrato(todos)
	if (!fatos || saiuPeloFollowUp(fatos)) return null
	const { lead, responsavel, envio, visita, negociacao, processo, followUp, registroEm } = fatos

	const posicao = (
		coluna: ColunaDaPessoa,
		motivo: MotivoDoCartao,
		desde: Date,
		prazoDias: number | null,
		extra: Partial<Posicao> = {},
	): Posicao => {
		const venceEm = prazoDias === null ? null : new Date(desde.getTime() + prazoDias * DIA_MS)
		return {
			coluna,
			motivo,
			desde,
			venceEm,
			parado: venceEm !== null && agora > venceEm,
			quando: null,
			quantidade: null,
			etapa: null,
			corretor: responsavel,
			...extra,
		}
	}

	const visitaNova = visitaDepoisDaRecusa(fatos)
	if (negociacao?.viva && !visitaNova) {
		const movimento = processo?.movimentoEm ?? negociacao.movimentoEm
		// Retomou e ainda não há processo novo: o último é o recusado.
		if (
			followUp?.encerramento === 'RETOMOU' &&
			followUp.encerradoEm &&
			processo?.etapa === 'CREDITO_NAO_APROVADO'
		)
			return posicao('CREDITO', 'RETOMOU', followUp.encerradoEm, prazos.processoParadoDias)
		// Como no próximo passo da ficha: a correção e o crédito vêm antes dos documentos.
		const antesDosDocumentos = processo?.etapa === 'INCONFORME' || processo?.etapa === 'CREDITO_NAO_APROVADO'
		if (fatos.documentosFaltando > 0 && !antesDosDocumentos)
			return posicao('CREDITO', 'FALTAM_DOCUMENTOS', movimento, prazos.processoParadoDias, {
				quantidade: fatos.documentosFaltando,
			})
		return posicao('CREDITO', 'PROCESSO', movimento, prazos.processoParadoDias, {
			etapa: processo?.etapa ?? null,
		})
	}

	if (lead?.estado === 'SEM_POSSIBILIDADE' && !visitaNova) return null

	if (visita?.estado === 'AGENDADA') {
		const quando = visita.inicioEm
		return visita.fimEm < agora
			? posicao('VISITA', 'VISITA_SEM_RESULTADO', visita.fimEm, PRAZO_DA_VISITA_DIAS, { quando })
			: posicao('VISITA', 'VISITA_MARCADA', visita.criadaEm, null, { quando })
	}
	// Daqui para baixo, `negociacao` é a cancelada, ou a viva do crédito recusado com visita nova.
	// A realizada conta de quando aconteceu: a negociação pode ter caído entre a marcação e a visita.
	const daVisita = visita?.estado === 'REALIZADA' ? visita.inicioEm : visita?.criadaEm
	const canceladaDepois = negociacao && !negociacao.viva && (!daVisita || negociacao.movimentoEm > daVisita)
	if (visita?.estado === 'REALIZADA' && !canceladaDepois)
		return posicao('VISITA', 'VISITOU', registroEm, prazos.clienteSemContatoDias, {
			quando: visita.inicioEm,
		})

	if (envio?.situacao === 'AGUARDANDO')
		return posicao('CORRETOR', 'ESPERA_ACEITE', envio.enviadoEm, null, {
			quando: envio.expiraEm,
			corretor: envio.corretor,
		})

	if (responsavel) {
		const cliente = prazos.clienteSemContatoDias
		if (canceladaDepois) return posicao('CORRETOR', 'NEGOCIACAO_CANCELADA', registroEm, cliente)
		if (visita) return posicao('CORRETOR', 'REMARCAR_VISITA', registroEm, cliente)
		if (lead?.estado !== 'NOVO' && lead?.estado !== 'CONTATO_PENDENTE')
			return posicao('CORRETOR', 'COMBINAR_VISITA', registroEm, cliente)
		// Aceitar ou vincular não mexe no lead: sem essa data, quem esperou na Triagem chegaria vencido.
		const chegou = envio?.situacao === 'ACEITO' ? envio.fim : fatos.vinculadoEm
		const desde = chegou && chegou > lead.atualizadoEm ? chegou : lead.atualizadoEm
		return posicao('CORRETOR', 'FALAR', desde, prazos.leadSemContatoDias)
	}

	const semAceite = envio?.situacao === 'RECUSADO' || envio?.situacao === 'EXPIRADO' ? envio : null
	const esperas = [lead?.criadoEm, lead?.voltouEm, semAceite?.fim].filter(em => em instanceof Date)
	return posicao(
		'TRIAGEM',
		semAceite ? `ENVIO_${semAceite.situacao as 'RECUSADO' | 'EXPIRADO'}` : 'CHEGOU',
		esperas.length ? new Date(Math.max(...esperas.map(Number))) : registroEm,
		PRAZO_DA_TRIAGEM_DIAS,
		{ corretor: semAceite?.corretor ?? null },
	)
}

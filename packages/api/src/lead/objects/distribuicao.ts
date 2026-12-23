import { SituacaoDoEnvio } from '@lead/enums'
import { dentroDoHorario, minutosNoHorario } from './horarioDaDistribuicao'
import type { RegrasDaDistribuicao } from './RegrasDaDistribuicao'

/** Como a passagem do lead pela distribuição terminou. */
export type DesfechoDaDistribuicao = 'ACEITO' | 'DEVOLVIDO' | 'MANUAL' | 'FORA_DA_FILA'

/** Um envio do lead desde que ele entrou na distribuição, na ordem de nascimento. */
export interface EnvioNaDistribuicao {
	id: string
	corretorId: string
	/** Da distribuição (`enviado_por` nulo) ou da gerente, à mão. */
	automatico: boolean
	situacao: SituacaoDoEnvio
	/** O destino segue ativo: o desativado não consegue mais aceitar. */
	corretorAtivo: boolean
}

/** O lead como a distribuição o vê, lido com a linha dele travada. */
export interface LeadNaDistribuicao {
	/** Nulo no lead da captura. */
	clienteId: string | null
	/** Quando a distribuição pegou o lead: daqui conta o prazo de "ninguém disponível". */
	entrouEm: Date
	/** A régua da A02 (estado da fila, sem negociação viva). */
	naFila: boolean
	/** O lead ainda não tem corretor: nem responsável da captura, nem `cliente.corretor_id`. */
	semResponsavel: boolean
	/**
	 * A gerente já mexeu nele, ou no lead da captura fundido nele: o envio à mão, o "Avançar para…"/"Voltar para…" ou o
	 * contato registrado (N6, revisão 2 da #439). O lead que ela moveu é dela, e a passagem que a fusão trouxe acaba.
	 */
	movidoPelaGerente: boolean
	/** O corretor do link por onde a pessoa chegou (`lead.corretor_origem_id`), ou nulo. */
	corretorDoLinkId: string | null
	envios: readonly EnvioNaDistribuicao[]
}

/**
 * Quem está recebendo leads agora (corretor ativo e sem pausa), na ordem do rodízio. `ocupado`: tem um envio esperando
 * o aceite (de qualquer lead, da distribuição ou da gerente) e por isso não recebe outro agora (decisão de 21/12).
 */
export interface CandidatoNaDistribuicao {
	id: string
	ocupado: boolean
	/**
	 * A linha dele está travada por outra transação (a desativação, a pausa da gerente, a pausa automática de outra
	 * passada; review da #439): ele conta como quem falta tentar, mas não recebe agora. O lead espera a próxima passada,
	 * em vez de ler "acabaram os corretores" e voltar à gerente antes das tentativas.
	 */
	travado?: boolean
}

export type PassoDaDistribuicao =
	| {
			tipo: 'ESPERAR'
			motivo: 'AGUARDANDO_ACEITE' | 'FORA_DO_HORARIO' | 'NINGUEM_DISPONIVEL' | 'NA_FILA'
	  }
	| {
			tipo: 'ENVIAR'
			corretorId: string
			/** 1 na primeira. */
			tentativa: number
			doLink: boolean
			/** O envio aguardando de quem foi desativado: encerra antes do prazo, porque ele não aceita mais. */
			encerrarEnvioId: string | null
	  }
	| { tipo: 'DEVOLVER'; tentativas: number; encerrarEnvioId: string | null }
	| { tipo: 'ENCERRAR'; desfecho: Exclude<DesfechoDaDistribuicao, 'DEVOLVIDO'>; envioAceitoId: string | null }

/**
 * O próximo passo da distribuição para um lead (desenho de 08/12/2026, refeito em 21/12), sem banco: quem chama lê o
 * lead travado e os candidatos, e grava o que este passo disser.
 *
 * - Envio à mão da gerente, ou o lead que ganhou corretor por outro caminho: a distribuição sai (`MANUAL`).
 * - Envio da distribuição aceito: sai como `ACEITO`, e começa a cobrança do primeiro contato.
 * - Lead fora da fila (encerrado, negociação viva): sai calada.
 * - Envio aguardando: espera os minutos dele. O do corretor desativado não espera: ele não aceita mais.
 * - Já tentou `tentativas` corretores: devolve à gerente, com aviso.
 * - Fora do horário: espera a abertura (o lead da noite sai às 8 h).
 * - O corretor do link recebe primeiro, se está recebendo e livre; depois o rodízio, sem repetir quem já recebeu este
 *   lead e **pulando quem tem envio esperando aceite** (21/12). A carteira não pesa.
 * - Quem falta tentar está todo ocupado (ou com a linha travada agora): o lead espera a vez (`NA_FILA`). É o que faz os leads da noite saírem às 8 h
 *   um por corretor: cada um só recebe outro depois de responder ou de o prazo vencer.
 * - Ninguém recebendo: sem nenhuma tentativa, espera `semNinguemMinutos` do horário desde que entrou e então devolve à
 *   gerente (21/12; antes esperava sem prazo); com tentativa, devolve na hora.
 *
 * `candidatos` são os que estão recebendo agora, na ordem do rodízio: quem recebeu da distribuição há mais tempo (ou
 * nunca) vem primeiro.
 */
export function proximoPassoDaDistribuicao(
	lead: LeadNaDistribuicao,
	candidatos: readonly CandidatoNaDistribuicao[],
	agora: Date,
	regras: Pick<RegrasDaDistribuicao, 'tentativas' | 'abreAs' | 'fechaAs' | 'semNinguemMinutos'>,
): PassoDaDistribuicao {
	if (lead.envios.some(e => !e.automatico))
		return { tipo: 'ENCERRAR', desfecho: 'MANUAL', envioAceitoId: null }
	const aceito = lead.envios.find(e => e.situacao === SituacaoDoEnvio.ACEITO)
	if (aceito) return { tipo: 'ENCERRAR', desfecho: 'ACEITO', envioAceitoId: aceito.id }
	if (lead.movidoPelaGerente) return { tipo: 'ENCERRAR', desfecho: 'MANUAL', envioAceitoId: null }
	if (!lead.naFila) return { tipo: 'ENCERRAR', desfecho: 'FORA_DA_FILA', envioAceitoId: null }
	if (!lead.semResponsavel) return { tipo: 'ENCERRAR', desfecho: 'MANUAL', envioAceitoId: null }

	const ultimo = lead.envios.at(-1)
	let encerrarEnvioId: string | null = null
	if (ultimo?.situacao === SituacaoDoEnvio.AGUARDANDO) {
		if (ultimo.corretorAtivo) return { tipo: 'ESPERAR', motivo: 'AGUARDANDO_ACEITE' }
		encerrarEnvioId = ultimo.id
	}

	const tentadas = lead.envios.length
	const devolver = { tipo: 'DEVOLVER', tentativas: tentadas, encerrarEnvioId } as const
	if (tentadas >= regras.tentativas) return devolver
	/** O envio do desativado que não pode seguir agora também se encerra: ninguém mais o aceita. */
	if (!dentroDoHorario(agora, regras))
		return encerrarEnvioId ? devolver : { tipo: 'ESPERAR', motivo: 'FORA_DO_HORARIO' }

	const jaRecebeu = new Set(lead.envios.map(e => e.corretorId))
	const aindaNao = candidatos.filter(c => !jaRecebeu.has(c.id))
	const livres = aindaNao.filter(c => !c.ocupado && !c.travado)
	const doLink =
		tentadas === 0 && lead.corretorDoLinkId && livres.some(c => c.id === lead.corretorDoLinkId)
			? lead.corretorDoLinkId
			: null
	const proximo = doLink ?? livres[0]?.id
	if (proximo) {
		return {
			tipo: 'ENVIAR',
			corretorId: proximo,
			tentativa: tentadas + 1,
			doLink: proximo === doLink,
			encerrarEnvioId,
		}
	}
	/**
	 * Quem falta tentar está ocupado ou com a linha travada: o lead espera a vez, mesmo com o envio do desativado em
	 * aberto (N3, revisão 2 da #439). Devolver aqui mandava à gerente com 1 de 3 tentativas; o envio dele vence sozinho
	 * no prazo, e a passada que achar alguém livre o encerra antes (`encerrarEnvioId` no `ENVIAR`).
	 */
	if (aindaNao.length > 0) return { tipo: 'ESPERAR', motivo: 'NA_FILA' }
	if (tentadas === 0 && minutosNoHorario(lead.entrouEm, agora, regras) < regras.semNinguemMinutos)
		return { tipo: 'ESPERAR', motivo: 'NINGUEM_DISPONIVEL' }
	return devolver
}

/** A cobrança do primeiro contato, para o lead que a distribuição entregou e o corretor aceitou. */
export interface CobrancaNaDistribuicao {
	aceitaEm: Date
	cobrado: boolean
	gerenteAvisada: boolean
}

/**
 * O que a cobrança faz agora: os minutos contam só dentro do horário (o aceito às 19h50 não é cobrado de noite).
 * Com a rotina parada por horas, os dois prazos podem ter passado juntos: cobra e avisa na mesma passada.
 */
export function cobrancaDevida(
	cobranca: CobrancaNaDistribuicao,
	agora: Date,
	regras: Pick<RegrasDaDistribuicao, 'abreAs' | 'fechaAs' | 'cobrancaMinutos' | 'avisoAGerenteMinutos'>,
): { cobrar: boolean; avisarGerente: boolean; minutos: number } {
	const minutos = minutosNoHorario(cobranca.aceitaEm, agora, regras)
	return {
		cobrar: !cobranca.cobrado && minutos >= regras.cobrancaMinutos,
		avisarGerente: !cobranca.gerenteAvisada && minutos >= regras.avisoAGerenteMinutos,
		minutos,
	}
}

/** Quem pausou o corretor na distribuição (`usuario.distribuicao_pausada_por`). */
export type PausadoPor = 'CORRETOR' | 'GERENTE' | 'AUTOMATICA'

/** Como a equipe e o selo da barra mostram o corretor (21/12). */
export const SITUACOES_NA_DISTRIBUICAO = [
	'RECEBENDO',
	'PAUSADO_POR_ELE',
	'PAUSADO_PELA_GERENTE',
	'PAUSADO_SOZINHO',
	'FORA_DO_HORARIO',
] as const
export type SituacaoNaDistribuicao = (typeof SITUACOES_NA_DISTRIBUICAO)[number]

/**
 * A situação do corretor agora: a pausa vale até a hora dela (passou, ele volta sozinho, sem gravação); sem pausa,
 * recebe dentro do horário e fica "fora do horário" fora dele.
 */
export function situacaoNaDistribuicao(
	pausa: { ate: Date | null; por: PausadoPor | null },
	agora: Date,
	horario: Pick<RegrasDaDistribuicao, 'abreAs' | 'fechaAs'>,
): SituacaoNaDistribuicao {
	if (pausa.ate && pausa.por && pausa.ate.getTime() > agora.getTime()) {
		if (pausa.por === 'AUTOMATICA') return 'PAUSADO_SOZINHO'
		return pausa.por === 'GERENTE' ? 'PAUSADO_PELA_GERENTE' : 'PAUSADO_POR_ELE'
	}
	return dentroDoHorario(agora, horario) ? 'RECEBENDO' : 'FORA_DO_HORARIO'
}

/**
 * As ações que a distribuição automática grava no lead (a pausa grava no usuário): são do sistema, e não mudam a etapa.
 * A marca "por fora" da A02 (o "Avançar para…" da gerente sem evento do lead depois, #441) passa por elas: o envio, a
 * devolução e a cobrança não apagam o que a gerente fez.
 */
export const ACOES_DA_DISTRIBUICAO_NO_LEAD = [
	'enviar_lead_pela_distribuicao',
	'devolver_lead_a_gerente',
	'cobrar_primeiro_contato',
	'avisar_gerente_sem_contato',
] as const

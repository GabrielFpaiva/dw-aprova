import { SituacaoDoEnvio } from '@lead/enums'
import { dentroDoHorario, minutosNoHorario } from './horarioDaEsteira'
import type { RegrasDaEsteira } from './RegrasDaEsteira'

/** Como a passagem do lead pela esteira terminou. */
export type DesfechoDaEsteira = 'ACEITO' | 'DEVOLVIDO' | 'MANUAL' | 'FORA_DA_FILA'

/** Um envio do lead desde que ele entrou na esteira, na ordem de nascimento. */
export interface EnvioNaEsteira {
	id: string
	corretorId: string
	/** Da esteira (`enviado_por` nulo) ou da gerente, à mão. */
	automatico: boolean
	situacao: SituacaoDoEnvio
	/** O destino segue ativo: o desativado não consegue mais aceitar. */
	corretorAtivo: boolean
}

/** O lead como a esteira o vê, lido com a linha dele travada. */
export interface LeadNaEsteira {
	/** Nulo no lead da captura. */
	clienteId: string | null
	/** A régua da A02 (estado da fila, sem negociação viva). */
	naFila: boolean
	/** O lead ainda não tem corretor: nem responsável da captura, nem `cliente.corretor_id`. */
	semResponsavel: boolean
	/** O corretor do link por onde a pessoa chegou (`lead.corretor_origem_id`), ou nulo. */
	corretorDoLinkId: string | null
	envios: readonly EnvioNaEsteira[]
}

export type PassoDaEsteira =
	| { tipo: 'ESPERAR'; motivo: 'AGUARDANDO_ACEITE' | 'FORA_DO_HORARIO' | 'NINGUEM_DISPONIVEL' }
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
	| { tipo: 'ENCERRAR'; desfecho: Exclude<DesfechoDaEsteira, 'DEVOLVIDO'>; envioAceitoId: string | null }

/**
 * O próximo passo da esteira para um lead (desenho de 08/12/2026), sem banco: quem chama lê o lead travado e os
 * candidatos, e grava o que este passo disser.
 *
 * - Envio à mão da gerente, ou o lead que ganhou corretor por outro caminho: a esteira sai (`MANUAL`).
 * - Envio da esteira aceito: sai como `ACEITO`, e começa a cobrança do primeiro contato.
 * - Lead fora da fila (encerrado, negociação viva): sai calada.
 * - Envio aguardando: espera os minutos dele. O do corretor desativado não espera: ele não aceita mais.
 * - Já tentou `tentativas` corretores: devolve à gerente, com aviso.
 * - Fora do horário: espera a abertura (o lead da noite sai às 8 h).
 * - O corretor do link recebe primeiro, se está no rodízio; depois o rodízio, sem repetir quem já recebeu este lead.
 * - Ninguém no rodízio: sem nenhuma tentativa, espera alguém ligar; com tentativa, devolve.
 *
 * `candidatos` são os que podem receber agora (ativos, ligados no rodízio), na ordem do rodízio: quem recebeu da
 * esteira há mais tempo vem primeiro.
 */
export function proximoPassoDaEsteira(
	lead: LeadNaEsteira,
	candidatos: readonly string[],
	agora: Date,
	regras: Pick<RegrasDaEsteira, 'tentativas' | 'abreAs' | 'fechaAs'>,
): PassoDaEsteira {
	if (lead.envios.some(e => !e.automatico))
		return { tipo: 'ENCERRAR', desfecho: 'MANUAL', envioAceitoId: null }
	const aceito = lead.envios.find(e => e.situacao === SituacaoDoEnvio.ACEITO)
	if (aceito) return { tipo: 'ENCERRAR', desfecho: 'ACEITO', envioAceitoId: aceito.id }
	if (!lead.naFila) return { tipo: 'ENCERRAR', desfecho: 'FORA_DA_FILA', envioAceitoId: null }
	if (!lead.semResponsavel) return { tipo: 'ENCERRAR', desfecho: 'MANUAL', envioAceitoId: null }

	const ultimo = lead.envios.at(-1)
	let encerrarEnvioId: string | null = null
	if (ultimo?.situacao === SituacaoDoEnvio.AGUARDANDO) {
		if (ultimo.corretorAtivo) return { tipo: 'ESPERAR', motivo: 'AGUARDANDO_ACEITE' }
		encerrarEnvioId = ultimo.id
	}

	const tentadas = lead.envios.length
	if (tentadas >= regras.tentativas) return { tipo: 'DEVOLVER', tentativas: tentadas, encerrarEnvioId }
	if (!dentroDoHorario(agora, regras)) {
		/** O envio do desativado que cai fora do horário também se encerra: ninguém mais o aceita. */
		return encerrarEnvioId
			? { tipo: 'DEVOLVER', tentativas: tentadas, encerrarEnvioId }
			: { tipo: 'ESPERAR', motivo: 'FORA_DO_HORARIO' }
	}

	const jaRecebeu = new Set(lead.envios.map(e => e.corretorId))
	const doLink =
		tentadas === 0 && lead.corretorDoLinkId && candidatos.includes(lead.corretorDoLinkId)
			? lead.corretorDoLinkId
			: null
	const proximo = doLink ?? candidatos.find(id => !jaRecebeu.has(id))
	if (proximo) {
		return {
			tipo: 'ENVIAR',
			corretorId: proximo,
			tentativa: tentadas + 1,
			doLink: proximo === doLink,
			encerrarEnvioId,
		}
	}
	if (tentadas === 0) return { tipo: 'ESPERAR', motivo: 'NINGUEM_DISPONIVEL' }
	return { tipo: 'DEVOLVER', tentativas: tentadas, encerrarEnvioId }
}

/** A cobrança do primeiro contato, para o lead que a esteira entregou e o corretor aceitou. */
export interface CobrancaNaEsteira {
	aceitaEm: Date
	cobrado: boolean
	gerenteAvisada: boolean
}

/**
 * O que a cobrança faz agora: os minutos contam só dentro do horário (o aceito às 19h50 não é cobrado de noite).
 * Com a rotina parada por horas, os dois prazos podem ter passado juntos: cobra e avisa na mesma passada.
 */
export function cobrancaDevida(
	cobranca: CobrancaNaEsteira,
	agora: Date,
	regras: Pick<RegrasDaEsteira, 'abreAs' | 'fechaAs' | 'cobrancaMinutos' | 'avisoAGerenteMinutos'>,
): { cobrar: boolean; avisarGerente: boolean; minutos: number } {
	const minutos = minutosNoHorario(cobranca.aceitaEm, agora, regras)
	return {
		cobrar: !cobranca.cobrado && minutos >= regras.cobrancaMinutos,
		avisarGerente: !cobranca.gerenteAvisada && minutos >= regras.avisoAGerenteMinutos,
		minutos,
	}
}

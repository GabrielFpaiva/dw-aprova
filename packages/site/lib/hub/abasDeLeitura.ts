import type { InteresseNaAba, VisitaNaAba } from '@/components/hub/AbasDeLeitura'
import { type EstadoDoInteresse, ETAPA_DO_INTERESSE } from '@/components/hub/etapas'
import type { EventoAuditado } from '@/components/hub/ListaDeEventos'
import type { TomSelo } from '@/components/hub/Selo'
import { data, diaMes, hora } from './formatar'
import { alvoDoEvento, autorDoEvento, leituraDaAcao } from './leituraDaAuditoria'
import { detalheDoImovel } from './preferenciaDeAndar'

/**
 * As abas Interesses, Visitas e Histórico do cliente (D05, B16) e da negociação (B08): o que a API
 * manda (`InteressesDoCliente`, `VisitasOutputSchema`, `HistoricoOutputSchema`) e como vira linha.
 */

export type { EstadoDoInteresse }

export interface InteresseLido {
	id: string
	/** "Reserva do Vale · T2 · 411", ou "Reserva do Vale · Térreo" sem unidade (task 93). */
	unidade: string
	unidadeId: string | null
	metragem: string | null
	valor: string | null
	estado: EstadoDoInteresse
	desdeEm: Date
	atualizadoEm: Date
	corretor: string | null
}

export interface VisitaLida {
	id: string
	unidade: string
	inicioEm: Date
	fimEm: Date
	local: string
	estado: 'AGENDADA' | 'REALIZADA' | 'NAO_COMPARECEU' | 'CANCELADA'
	motivo: string | null
	remarcacoes: number
	corretor: string | null
}

export interface EventoLido {
	id: string
	em: Date
	acao: string
	entidade: string
	entidadeId: string
	autorTipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	autor: string | null
	papel: string | null
	dados: Record<string, unknown>
}

export interface HistoricoLido {
	total: number
	eventos: EventoLido[]
}

const SITUACAO_DA_VISITA: Record<VisitaLida['estado'], { rotulo: string; tom: TomSelo }> = {
	AGENDADA: { rotulo: 'Agendada', tom: 'info' },
	REALIZADA: { rotulo: 'Realizada', tom: 'green' },
	NAO_COMPARECEU: { rotulo: 'Não compareceu', tom: 'warn' },
	CANCELADA: { rotulo: 'Cancelada', tom: 'neutro' },
}

export function interesseNaAba(lido: InteresseLido): InteresseNaAba {
	return {
		id: lido.id,
		unidade: lido.unidade,
		detalhe: detalheDoImovel(lido),
		// Na B05 a visita viva decide a linha; aqui, só leitura, vale o estado do interesse.
		situacao: ETAPA_DO_INTERESSE[lido.estado],
		desde: data(lido.desdeEm),
		corretor: lido.corretor ?? '—',
	}
}

export function visitaNaAba(lido: VisitaLida): VisitaNaAba {
	const remarcada =
		lido.remarcacoes > 0 ? `remarcada ${lido.remarcacoes} ${lido.remarcacoes === 1 ? 'vez' : 'vezes'}` : null
	return {
		id: lido.id,
		quando: `${data(lido.inicioEm)} · ${hora(lido.inicioEm)}–${hora(lido.fimEm)}`,
		unidade: lido.unidade,
		local: lido.local,
		situacao: SITUACAO_DA_VISITA[lido.estado],
		observacao: [lido.motivo, remarcada].filter(Boolean).join(' · ') || '—',
		corretor: lido.corretor ?? '—',
	}
}

export function eventoNaAba(lido: EventoLido): EventoAuditado {
	return {
		id: lido.id,
		dia: diaMes(lido.em),
		hora: hora(lido.em),
		...leituraDaAcao(lido.acao, lido.dados),
		alvo: alvoDoEvento(lido),
		autor: autorDoEvento(lido),
	}
}

/** De quem é o histórico que a aba mostra: o cliente, a negociação (B08) ou o processo (C02, task 19). */
export const ALVO_DO_HISTORICO = {
	clientes: { subtitulo: 'Tudo o que foi feito com este cliente, do mais recente' },
	negociacoes: { subtitulo: 'Tudo o que foi feito nesta negociação, do mais recente' },
	processos: { subtitulo: 'Tudo o que foi feito neste processo, do mais recente' },
} as const
export type AlvoDoHistorico = keyof typeof ALVO_DO_HISTORICO

/**
 * A rota da API do histórico do alvo. O processo é lido pelo correspondente com o processo atribuído (task
 * 19); o cliente e a negociação, pela rota da carteira (corretor) e do Gerente.
 */
export const caminhoDoHistorico = (de: AlvoDoHistorico, id: string) =>
	de === 'processos' ? `/hub/correspondente/processos/${id}/historico` : `/hub/admin/${de}/${id}/historico`

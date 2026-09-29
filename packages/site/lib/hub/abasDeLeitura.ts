import type { InteresseNaAba, VisitaNaAba } from '@/components/hub/AbasDeLeitura'
import { SITUACAO_DO_INTERESSE, type SituacaoDoInteresse } from '@/components/hub/corretor/Interesses'
import type { EventoAuditado } from '@/components/hub/ListaDeEventos'
import type { TomSelo } from '@/components/hub/Selo'
import { data, diaMes, dinheiro, hora } from './formatar'
import { alvoDoEvento, autorDoEvento, leituraDaAcao } from './leituraDaAuditoria'

/**
 * As abas Interesses, Visitas e Histórico do cliente (D05, B16) e da negociação (B08): o que a API
 * manda (`InteressesDoCliente`, `VisitasOutputSchema`, `HistoricoOutputSchema`) e como vira linha.
 */

export type EstadoDoInteresse =
	| 'RECEBIDO'
	| 'CONTATO_REALIZADO'
	| 'VISITA_AGENDADA'
	| 'UNIDADE_ESCOLHIDA'
	| 'CONVERTIDO'
	| 'NAO_SELECIONADO'

export interface InteresseLido {
	id: string
	unidade: string
	unidadeId: string
	metragem: string
	valor: string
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

/**
 * A situação do interesse com os rótulos da B05. Lá a visita viva decide a linha; aqui, só leitura,
 * vale o estado do interesse — `VISITA_AGENDADA` é "Visita marcada".
 */
const SITUACAO: Record<EstadoDoInteresse, SituacaoDoInteresse> = {
	RECEBIDO: 'AGUARDANDO_CONTATO',
	CONTATO_REALIZADO: 'CONTATO_FEITO',
	VISITA_AGENDADA: 'VISITA_MARCADA',
	UNIDADE_ESCOLHIDA: 'CLIENTE_ESCOLHEU',
	CONVERTIDO: 'CONVERTIDO',
	NAO_SELECIONADO: 'NAO_SELECIONADO',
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
		detalhe: `${Number(lido.metragem)} m² · ${dinheiro(lido.valor)}`,
		situacao: SITUACAO_DO_INTERESSE[SITUACAO[lido.estado]],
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
		...leituraDaAcao(lido.acao),
		alvo: alvoDoEvento(lido),
		autor: autorDoEvento(lido),
	}
}

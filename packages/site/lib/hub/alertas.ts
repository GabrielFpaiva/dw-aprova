import type { Perfil } from './perfil'

/**
 * Espelho de `TIPOS_COM_PREFERENCIA` (api, `shared/notificacao/enums.ts`), na ordem do pen. Site e
 * API sobem separados, então a lista não importa a API: a conectada da G04 filtra por ela as chaves
 * que o `GET /notificacoes/preferencias` devolveu, e monta o `PUT` a partir do que ele trouxe.
 */
export const TIPOS_DA_G04 = [
	'DOCUMENTO_PARA_REVISAR',
	'PENDENCIA_DO_CORRESPONDENTE',
	'INTERESSE_NOVO',
	'SOLICITACAO_ADMINISTRATIVA',
	'PROCESSO_PARADO',
	'RETORNO_DA_CAIXA',
	'CLIENTE_SEM_CONTATO',
	'CONSULTA_DE_CREDITO',
	'DESISTENCIA_AVISADA',
	'NEGOCIACAO_CANCELADA',
	'PROCESSO_ATRIBUIDO',
	'SIMULACAO_PRONTA',
	'LEAD_ENVIADO',
] as const
export type TipoDaG04 = (typeof TIPOS_DA_G04)[number]

/** Os rótulos da G04 (pen `ANxCt`; fase 1E, decisão 11). */
export const ALERTAS: Record<TipoDaG04, { titulo: string; detalhe: string }> = {
	DOCUMENTO_PARA_REVISAR: {
		titulo: 'Documento para revisar',
		detalhe: 'Um arquivo foi anexado e espera sua revisão',
	},
	PENDENCIA_DO_CORRESPONDENTE: {
		titulo: 'Pendência do correspondente',
		detalhe: 'O correspondente ou o banco pediu correção e a tarefa é sua',
	},
	INTERESSE_NOVO: { titulo: 'Interesse novo', detalhe: 'Um cliente marcou interesse numa unidade sua' },
	SOLICITACAO_ADMINISTRATIVA: {
		titulo: 'Solicitação ao Gerente',
		detalhe: 'Pedido de acesso esperando decisão',
	},
	PROCESSO_PARADO: { titulo: 'Processo parado', detalhe: 'Sem movimento há mais dias que o limite' },
	RETORNO_DA_CAIXA: { titulo: 'Conformidade', detalhe: 'Em conformidade ou não está em conformidade' },
	CLIENTE_SEM_CONTATO: { titulo: 'Cliente sem contato', detalhe: 'Passou do prazo desde o último registro' },
	CONSULTA_DE_CREDITO: {
		titulo: 'Consulta de crédito',
		detalhe: 'Resultado da consulta de um cliente seu, quando sai depois do cadastro',
	},
	DESISTENCIA_AVISADA: {
		titulo: 'Desistência avisada',
		detalhe: 'O corretor avisou que o cliente quer desistir depois do contrato',
	},
	NEGOCIACAO_CANCELADA: { titulo: 'Negociação cancelada', detalhe: 'Uma negociação sua foi cancelada' },
	/** Fase 1D: a sinalização "documentação anexada" atribui o processo ao correspondente. */
	PROCESSO_ATRIBUIDO: { titulo: 'Processo atribuído', detalhe: 'Um processo novo ficou com você' },
	/** A simulação por PDF: o corretor é avisado de cada simulação registrada. */
	SIMULACAO_PRONTA: {
		titulo: 'Simulação pronta',
		detalhe: 'O correspondente registrou a simulação de um cliente seu',
	},
	/** Task 63: o Gerente enviou um lead ao corretor, que tem 5 minutos para aceitar. */
	LEAD_ENVIADO: {
		titulo: 'Lead enviado',
		detalhe: 'O Gerente enviou um lead para você aceitar em 5 minutos',
	},
}

/**
 * Os tipos que só um papel recebe (review da #189): a linha dele na G04 dos outros é um interruptor que não
 * faz nada. O `LEAD_ENVIADO` vai só ao corretor do envio. O tipo fora deste mapa aparece para todos, como
 * o desconhecido.
 */
const SO_PARA: Partial<Record<string, readonly Perfil['papel'][]>> = {
	LEAD_ENVIADO: ['CORRETOR'],
}

export function tipoNaG04Do(tipo: string, papel: Perfil['papel'] | undefined): boolean {
	const papeis = SO_PARA[tipo]
	return !papeis || (!!papel && papeis.includes(papel))
}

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
	'FOLLOW_UP',
	'FORMULARIO_LIBERADO',
	'CARTEIRA_RECEBIDA',
	'ACAO_DA_GERENTE',
	'LEAD_SEM_CONTATO',
	'LEAD_DEVOLVIDO',
	'DISTRIBUICAO_PAUSADA',
	'CONVERSA_PARA_A_EQUIPE',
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
		// task 106.5: também a pré-análise que ficou sem correspondente, que o Gerente atribui na ficha do cliente
		detalhe: 'Pedido de acesso esperando decisão, ou pré-análise sem correspondente para atribuir',
	},
	PROCESSO_PARADO: { titulo: 'Processo parado', detalhe: 'Sem movimento há mais dias que o limite' },
	/**
	 * Task 69: a conformidade que abre o financeiro avisa, pelo mesmo tipo, quem o registra. Quem desliga
	 * a "Conformidade" deixa de receber também a venda pronta para o financeiro.
	 */
	RETORNO_DA_CAIXA: {
		titulo: 'Conformidade',
		detalhe:
			'Em conformidade ou não está em conformidade; para quem registra o financeiro, a venda que ficou conforme',
	},
	CLIENTE_SEM_CONTATO: { titulo: 'Cliente sem contato', detalhe: 'Passou do prazo desde o último registro' },
	/**
	 * O tipo do aviso da análise de crédito (task 65): o corretor recebe o resultado, e o correspondente,
	 * o crédito aprovado que ele simula a seguir. O título é o do pen. Quem desligou o aviso da consulta
	 * ao bureau deixa de receber também o resultado da análise: é o mesmo tipo.
	 */
	CONSULTA_DE_CREDITO: {
		titulo: 'Consulta de crédito',
		detalhe:
			'Resultado da análise de crédito de um cliente seu; o correspondente recebe o aprovado para simular',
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
		detalhe:
			'O Gerente enviou um lead para você aceitar em 5 minutos; sempre na hora, mesmo com o resumo diário',
	},
	/** Task 71: fora do pen (a G04 do pen é anterior ao follow-up); a rotina das 8 h avisa no dia. */
	FOLLOW_UP: {
		titulo: 'Follow-up mensal',
		detalhe: 'Chegou o dia de voltar a falar com um cliente que não seguiu',
	},
	/** Task 03: fora do pen, como o follow-up; o correspondente liberou o formulário para o cliente assinar. */
	FORMULARIO_LIBERADO: {
		titulo: 'Formulário para assinar',
		detalhe: 'O correspondente liberou o formulário de um cliente seu: baixe, imprima e leve para assinar',
	},
	CARTEIRA_RECEBIDA: {
		titulo: 'Carteira recebida',
		detalhe: 'O Gerente passou para você a carteira de outro corretor',
	},
	/** Pedido da Jhulyenne (21/12), fora do pen: a gerente fez uma etapa sua, ou avançou e voltou o caso. */
	ACAO_DA_GERENTE: {
		titulo: 'Ação da gerente',
		detalhe: 'A gerente fez uma etapa sua, ou avançou ou voltou a etapa de um caso seu, com o motivo',
	},
	/** A distribuição automática (08/12/2026, refeita em 21/12): fora do pen, como o follow-up. */
	LEAD_SEM_CONTATO: {
		titulo: 'Lead sem primeiro contato',
		detalhe:
			'Um lead da distribuição automática foi aceito e o contato ainda não foi registrado; sempre na hora',
	},
	LEAD_DEVOLVIDO: {
		titulo: 'Lead devolvido pela distribuição',
		detalhe: 'Ninguém aceitou ou ninguém estava disponível, e o lead voltou para você; sempre na hora',
	},
	DISTRIBUICAO_PAUSADA: {
		titulo: 'Saída da distribuição',
		detalhe: 'Você deixou de responder leads seguidos e saiu da distribuição; sempre na hora',
	},
	/** Task 130.5, fora do pen. */
	CONVERSA_PARA_A_EQUIPE: {
		titulo: 'Alguém espera resposta no Direct',
		detalhe: 'A Duda passou a conversa para a equipe; sempre na hora',
	},
}

/**
 * Os tipos que só um papel recebe (review da #189): a linha dele na G04 dos outros é um interruptor que não
 * faz nada. O `LEAD_ENVIADO` vai só a quem recebe o envio, corretor ou outra gerente (task 118); o `FOLLOW_UP`, ao corretor dono ou ao Gerente
 * (task 71). O tipo fora deste mapa aparece para todos, como o desconhecido.
 */
const SO_PARA: Partial<Record<string, readonly Perfil['papel'][]>> = {
	LEAD_ENVIADO: ['CORRETOR', 'GERENTE'],
	FOLLOW_UP: ['CORRETOR', 'GERENTE'],
	// ao corretor da negociação; inativo, aos Gerentes (`responsavelOuGerentes`, task 03)
	FORMULARIO_LIBERADO: ['CORRETOR', 'GERENTE'],
	// a carteira de outro corretor, na redistribuição (task 98)
	CARTEIRA_RECEBIDA: ['CORRETOR'],
	// o corretor e o correspondente do caso que a gerente tocou (21/12)
	ACAO_DA_GERENTE: ['CORRETOR', 'CORRESPONDENTE'],
	// a distribuição automática (08/12/2026): a cobrança ao corretor e o aviso à gerente; a devolução, só à gerente; a
	// saída por falta de resposta, só ao corretor
	LEAD_SEM_CONTATO: ['CORRETOR', 'GERENTE'],
	LEAD_DEVOLVIDO: ['GERENTE'],
	DISTRIBUICAO_PAUSADA: ['CORRETOR'],
	// a Duda passou a conversa (task 130.5): todas as gerentes
	CONVERSA_PARA_A_EQUIPE: ['GERENTE'],
}

/**
 * O rótulo de um tipo na G04 de quem lê. O `DESISTENCIA_AVISADA` vai ao Gerente como o aviso do corretor, e ao
 * corretor só como o "Venda mantida" (task 35), que reusa o tipo sem um novo no banco: na G04 do corretor, a
 * linha diz o que ele recebe (review da #250). Os outros, e o Gerente, ficam com o texto do pen (`ALERTAS`).
 */
export function alertaDo(
	tipo: TipoDaG04,
	papel: Perfil['papel'] | undefined,
): { titulo: string; detalhe: string } {
	if (tipo === 'DESISTENCIA_AVISADA' && papel === 'CORRETOR')
		return { ...ALERTAS[tipo], detalhe: 'O Gerente manteve a venda depois do seu aviso de desistência' }
	return ALERTAS[tipo]
}

export function tipoNaG04Do(tipo: string, papel: Perfil['papel'] | undefined): boolean {
	const papeis = SO_PARA[tipo]
	return !papeis || (!!papel && papeis.includes(papel))
}

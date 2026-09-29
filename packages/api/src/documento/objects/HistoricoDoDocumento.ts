import { EventoDoHistorico } from '@documento/enums'

/** O que a leitura da trilha traz de cada linha para decidir o evento — nada de `dados` inteiro. */
export interface LinhaDaTrilha {
	acao: string
	/** `dados.situacao`, quando a ação grava. */
	situacao: string | null
	/** `dados.retomada`: o pedido repetido que não mudou estado. */
	retomada: boolean | null
}

/**
 * Qual ação da auditoria vira qual evento na linha do tempo da B09 (task 14). O pedido da URL de
 * envio (`iniciar_anexo`) e o envio do app antes de confirmar não contam: o arquivo ainda não chegou.
 * Retomada também não: é o mesmo pedido de novo. Fora da tabela, `null`, e a linha não aparece.
 */
export function eventoDoHistorico(linha: LinhaDaTrilha): EventoDoHistorico | null {
	switch (linha.acao) {
		case 'confirmar_anexo':
			return EventoDoHistorico.ANEXADO
		case 'confirmar_documento_do_onboarding':
			return linha.retomada ? null : EventoDoHistorico.ENVIADO_NO_APP
		case 'aprovar_documento':
			return EventoDoHistorico.APROVADO
		case 'devolver_documento':
			return EventoDoHistorico.CORRECAO_SOLICITADA
		case 'recolher_anexo_abandonado':
			return EventoDoHistorico.ABANDONADO
		// O anexo novo que toma a vaga de um envio preso grava o abandono do preso nesta ação.
		case 'iniciar_anexo':
			return linha.situacao === 'ABANDONADO' ? EventoDoHistorico.ABANDONADO : null
		case 'obter_documento':
		case 'abrir_arquivo_do_documento':
			return EventoDoHistorico.ABERTO
		case 'baixar_documento':
			return EventoDoHistorico.BAIXADO
		default:
			return null
	}
}

/** As ações da trilha que a leitura precisa buscar: as que `eventoDoHistorico` pode contar. */
export const ACOES_DO_HISTORICO = [
	'confirmar_anexo',
	'confirmar_documento_do_onboarding',
	'aprovar_documento',
	'devolver_documento',
	'recolher_anexo_abandonado',
	'iniciar_anexo',
	'obter_documento',
	'abrir_arquivo_do_documento',
	'baixar_documento',
] as const

/** Abrir e baixar: a B09 só mostra os do corretor (ver `HistoricoDosDocumentos`). */
export function ehAcesso(evento: EventoDoHistorico): boolean {
	return evento === EventoDoHistorico.ABERTO || evento === EventoDoHistorico.BAIXADO
}

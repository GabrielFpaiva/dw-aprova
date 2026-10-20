import { EventoDoHistorico, SituacaoDocumento } from '@documento/enums'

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
		case 'confirmar_documento_da_leva':
			return linha.retomada ? null : EventoDoHistorico.ENVIADO_NO_APP
		case 'aprovar_documento':
			return EventoDoHistorico.APROVADO
		case 'devolver_documento':
			return EventoDoHistorico.CORRECAO_SOLICITADA
		case 'recolher_anexo_abandonado':
			return EventoDoHistorico.ABANDONADO
		// O anexo novo que toma a vaga de um envio preso grava o abandono do preso nesta ação; o do
		// documento personalizado (task 89), na dele.
		case 'iniciar_anexo':
		case 'iniciar_anexo_personalizado':
		// o envio do app que outro arquivo do próprio app substituiu (task 31)
		case 'iniciar_envio_da_leva':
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
	'confirmar_documento_da_leva',
	'aprovar_documento',
	'devolver_documento',
	'recolher_anexo_abandonado',
	'iniciar_anexo',
	'iniciar_anexo_personalizado',
	'iniciar_envio_da_leva',
	'obter_documento',
	'abrir_arquivo_do_documento',
	'baixar_documento',
] as const

/** Abrir e baixar: a B09 só mostra os do corretor (ver `HistoricoDosDocumentos`). */
export function ehAcesso(evento: EventoDoHistorico): boolean {
	return evento === EventoDoHistorico.ABERTO || evento === EventoDoHistorico.BAIXADO
}

/** O mínimo de um documento para saber de que vaga ele é (`vagasDoHistorico`). */
export interface DocumentoNaVaga {
	id: string
	tipo: string
	/** Com negociação, é anexo do corretor — o caminho de reenvio de uma devolução. */
	comNegociacao: boolean
	/**
	 * O envio do app sem negociação (origem `APP`), que desde a frente 4 da task 29 é o reenvio da devolução de um
	 * documento sem negociação: a mesma régua do `devolucoesEmAberto` (revisor da #299). Opcional, como lá.
	 */
	doApp?: boolean
	situacao: SituacaoDocumento
	/** Quando o documento nasceu, no relógio da aplicação. */
	criadoEm: number
	/** Quando virou `DEVOLVIDO`; nulo fora dele, ou em linha antiga sem a data (vale `criadoEm`). */
	devolvidoEm: number | null
	/**
	 * Quando virou `ABANDONADO`, lido da trilha (o documento não grava a data); nulo fora dele, ou sem
	 * o evento na trilha (vale `criadoEm`).
	 */
	abandonadoEm: number | null
}

/**
 * De que vaga é cada documento, para a B09 contar uma linha do tempo por vaga (review da #150): o
 * tipo sozinho junta os dois contracheques da renda formal — e os quatro do onboarding — numa linha
 * só, e ninguém sabe qual foi aprovado e qual voltou.
 *
 * A vaga não é gravada: é a sequência de documentos em que cada um tomou o lugar do anterior. O
 * pareamento é o de `devolucoesEmAberto`, o mesmo que tira o "Corrigir" da B09: por tipo, em ordem
 * de `(criadoEm, id)`, o documento novo continua a vaga mais antiga que espera um arquivo — a do
 * devolvido antes de ele nascer, se ele veio pela negociação (ou pelo app, para o devolvido sem negociação), ou a do
 * envio abandonado antes de ele nascer. Senão, abre uma vaga: dois contracheques sobem em paralelo (`IniciarAnexo` deixa), e o
 * abandono de um depois de o outro nascer não faz do outro um reenvio (segundo review da #150). Devolve, por id de documento, o id do documento que abriu a vaga dele.
 */
export function vagasDoHistorico(documentos: readonly DocumentoNaVaga[]): Map<string, string> {
	const ordenados = [...documentos].sort(
		(a, b) => a.criadoEm - b.criadoEm || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	)
	const abertasPorTipo = new Map<string, { abertura: string; ultimo: DocumentoNaVaga }[]>()
	const vagaDe = new Map<string, string>()
	for (const documento of ordenados) {
		const abertas = abertasPorTipo.get(documento.tipo) ?? []
		const vaga = abertas.find(v => esperaArquivo(v.ultimo, documento))
		if (vaga) vaga.ultimo = documento
		else abertas.push({ abertura: documento.id, ultimo: documento })
		abertasPorTipo.set(documento.tipo, abertas)
		vagaDe.set(documento.id, vaga?.abertura ?? documento.id)
	}
	return vagaDe
}

function esperaArquivo(ultimo: DocumentoNaVaga, novo: DocumentoNaVaga): boolean {
	if (ultimo.situacao === SituacaoDocumento.ABANDONADO)
		return (ultimo.abandonadoEm ?? ultimo.criadoEm) <= novo.criadoEm
	return (
		ultimo.situacao === SituacaoDocumento.DEVOLVIDO &&
		// o anexo da negociação, ou o envio do app depois da devolução de um documento sem ela (`devolucoesEmAberto`)
		(novo.comNegociacao || (novo.doApp === true && !ultimo.comNegociacao)) &&
		(ultimo.devolvidoEm ?? ultimo.criadoEm) <= novo.criadoEm
	)
}

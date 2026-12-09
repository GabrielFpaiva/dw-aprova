import type { TomSelo } from './Selo'

/** O `EstadoInteresse` da API. */
export type EstadoDoInteresse =
	| 'RECEBIDO'
	| 'CONTATO_REALIZADO'
	| 'VISITA_AGENDADA'
	| 'UNIDADE_ESCOLHIDA'
	| 'CONVERTIDO'
	| 'NAO_SELECIONADO'

/**
 * O nome de cada estado do interesse, o mesmo na fila da B10, nas abas Interesses, na jornada da
 * D05/A06 e na carteira (anexo B, item 52: eram três nomes por estado). É o nome que o pen usa na
 * maioria das telas. O tom é da fila: cada lista que reusa o nome decide o próprio tom.
 */
export const ETAPA_DO_INTERESSE: Record<EstadoDoInteresse, { rotulo: string; tom: TomSelo }> = {
	RECEBIDO: { rotulo: 'Interesse recebido', tom: 'warn' },
	CONTATO_REALIZADO: { rotulo: 'Contato realizado', tom: 'info' },
	VISITA_AGENDADA: { rotulo: 'Visita agendada', tom: 'info' },
	UNIDADE_ESCOLHIDA: { rotulo: 'Cliente escolheu o imóvel', tom: 'green' },
	CONVERTIDO: { rotulo: 'Virou negociação', tom: 'green' },
	NAO_SELECIONADO: { rotulo: 'Não selecionado', tom: 'neutro' },
}

/**
 * A etapa comercial mais recente de um cliente, como a carteira (A03) mostra. Não é um enum da
 * API: é a leitura combinada de `EstadoInteresse`, `EtapaNegociacao` e `EtapaProcesso`, do mais
 * avançado para trás. Quem liga a tela à API faz essa redução; a tela só pinta.
 */
export type EtapaCliente =
	| 'SEM_NEGOCIACAO'
	| 'INTERESSE_RECEBIDO'
	| 'VISITA_AGENDADA'
	| 'UNIDADE_ESCOLHIDA'
	| 'NEGOCIACAO_INICIADA'
	| 'FINANCIAMENTO'
	| 'INCONFORME'
	| 'CONFORME'
	| 'CONTRATO_ASSINADO'
	| 'IMOVEL_ENTREGUE'

/** Espelho de `ETAPAS_COMERCIAIS` (api, `hub/repositories/LeiturasDoHub.ts`); o teste cruza os dois. */
export const ETAPA_CLIENTE: Record<EtapaCliente, { rotulo: string; tom: TomSelo }> = {
	SEM_NEGOCIACAO: { rotulo: 'Sem negociação', tom: 'neutro' },
	INTERESSE_RECEBIDO: { rotulo: ETAPA_DO_INTERESSE.RECEBIDO.rotulo, tom: 'neutro' },
	VISITA_AGENDADA: { rotulo: ETAPA_DO_INTERESSE.VISITA_AGENDADA.rotulo, tom: 'warn' },
	UNIDADE_ESCOLHIDA: { rotulo: ETAPA_DO_INTERESSE.UNIDADE_ESCOLHIDA.rotulo, tom: 'neutro' },
	NEGOCIACAO_INICIADA: { rotulo: 'Negociação iniciada', tom: 'warn' },
	FINANCIAMENTO: { rotulo: 'Financiamento', tom: 'warn' },
	INCONFORME: { rotulo: 'Não conforme', tom: 'danger' },
	CONFORME: { rotulo: 'Em conformidade', tom: 'green' },
	CONTRATO_ASSINADO: { rotulo: 'Contrato assinado', tom: 'green' },
	// task 41: o mesmo selo do `ENTREGUE` da negociação (A05, B08)
	IMOVEL_ENTREGUE: { rotulo: 'Imóvel entregue', tom: 'green' },
}

/** `ETAPA_CLIENTE` com o fallback neutro para a etapa que o site não conhece (a API subiu antes). */
export function etapaDoCliente(etapa: string): { rotulo: string; tom: TomSelo } {
	return ETAPA_CLIENTE[etapa as EtapaCliente] ?? seloDesconhecido(etapa)
}

/**
 * Onde uma negociação ativa está, como a lista de negociações (A05) mostra: a `EtapaNegociacao`
 * aberta pelo que trava o próximo passo — uma solicitação pendente ou a `EtapaProcesso`.
 */
export type SituacaoNegociacao =
	| 'INICIADA'
	| 'DOCUMENTOS'
	| 'SIMULACAO'
	| 'AGUARDANDO_ASSINATURA'
	| 'FINANCIAMENTO'
	| 'INCONFORME'
	| 'CONFORME'
	| 'CREDITO_NAO_APROVADO'
	| 'TROCA_SOLICITADA'
	| 'CANCELAMENTO_SOLICITADO'
	| 'CONTRATO_ASSINADO'
	| 'ENTREGUE'
	| 'CANCELADA'

export const SITUACAO_NEGOCIACAO: Record<SituacaoNegociacao, { rotulo: string; tom: TomSelo }> = {
	INICIADA: { rotulo: 'Negociação iniciada', tom: 'info' },
	DOCUMENTOS: { rotulo: 'Documentos', tom: 'warn' },
	SIMULACAO: { rotulo: 'Simulação', tom: 'info' },
	AGUARDANDO_ASSINATURA: { rotulo: 'Aguardando assinatura', tom: 'warn' },
	FINANCIAMENTO: { rotulo: 'Financiamento', tom: 'info' },
	INCONFORME: { rotulo: 'Não conforme', tom: 'danger' },
	CONFORME: { rotulo: 'Em conformidade', tom: 'green' },
	/** A análise de crédito recusou ou condicionou (task 65): o processo encerrou, a negociação não. */
	CREDITO_NAO_APROVADO: { rotulo: 'Crédito não aprovado', tom: 'danger' },
	TROCA_SOLICITADA: { rotulo: 'Troca solicitada', tom: 'warn' },
	CANCELAMENTO_SOLICITADO: { rotulo: 'Cancelamento solicitado', tom: 'danger' },
	CONTRATO_ASSINADO: { rotulo: 'Contrato assinado', tom: 'green' },
	ENTREGUE: { rotulo: 'Imóvel entregue', tom: 'green' },
	CANCELADA: { rotulo: 'Cancelada', tom: 'neutro' },
}

/**
 * O selo de um valor que o site ainda não conhece: neutro, com o valor legível ("ETAPA_NOVA" vira
 * "Etapa nova"). Site e API sobem separados (review da #185): o valor novo da API não pode derrubar a
 * tela de antes com `undefined.tom`.
 */
export function seloDesconhecido(valor: string): { rotulo: string; tom: TomSelo } {
	const texto = valor.toLowerCase().replaceAll('_', ' ')
	return { rotulo: texto.charAt(0).toUpperCase() + texto.slice(1), tom: 'neutro' }
}

/** `SITUACAO_NEGOCIACAO` com o fallback neutro para a situação que o site não conhece. */
export function situacaoDaNegociacao(situacao: string): { rotulo: string; tom: TomSelo } {
	return SITUACAO_NEGOCIACAO[situacao as SituacaoNegociacao] ?? seloDesconhecido(situacao)
}

/**
 * O rótulo da etapa no cabeçalho de uma tela de detalhe (A04, A06, B08). O pen escreve o nome curto
 * nas listas (A03, A05, B04: "Financiamento") e o longo no cabeçalho, onde há espaço ("Financiamento
 * em andamento"). O tom é o mesmo; só o texto muda. "Não conforme" é o curto de "Não está em
 * conformidade" (teste de 28/09: o longo cortava a coluna).
 */
export function rotuloNoCabecalho(
	chave: string,
	selo: { rotulo: string; tom: TomSelo },
): { rotulo: string; tom: TomSelo } {
	const longo = NO_CABECALHO[chave]
	return longo ? { ...selo, rotulo: longo } : selo
}

/** Os nomes que não cabem na coluna de etapa das listas e vêm por extenso no cabeçalho. */
const NO_CABECALHO: Record<string, string> = {
	FINANCIAMENTO: 'Financiamento em andamento',
	INCONFORME: 'Não está em conformidade',
}

/**
 * A etapa de um processo de financiamento (A07): a `EtapaProcesso` da API, mais `AGUARDANDO_TROCA`,
 * que não é etapa do processo — é ele parado porque a negociação tem uma troca pendente. A etapa
 * final é a conformidade: em conformidade ou não.
 */
export type EtapaBancaria =
	| 'DOCUMENTOS_RECEBIDOS'
	| 'ANALISE_CREDITO'
	| 'SIMULACAO'
	| 'AGUARDANDO_ASSINATURA'
	| 'DOCUMENTACAO_ENVIADA'
	| 'EM_ANALISE'
	| 'INCONFORME'
	| 'CONFORME'
	| 'CANCELADO'
	| 'CREDITO_NAO_APROVADO'
	| 'AGUARDANDO_TROCA'

/**
 * `ANALISE_CREDITO` é o crédito já aprovado, esperando a simulação; os documentos recebidos esperam a
 * análise (task 65). O não aprovado encerra o processo.
 */
export const ETAPA_BANCARIA: Record<EtapaBancaria, { rotulo: string; tom: TomSelo }> = {
	DOCUMENTOS_RECEBIDOS: { rotulo: 'Documentos', tom: 'neutro' },
	ANALISE_CREDITO: { rotulo: 'Crédito aprovado', tom: 'green' },
	SIMULACAO: { rotulo: 'Simulação', tom: 'info' },
	AGUARDANDO_ASSINATURA: { rotulo: 'Aguardando assinatura', tom: 'warn' },
	DOCUMENTACAO_ENVIADA: { rotulo: 'Enviado', tom: 'info' },
	EM_ANALISE: { rotulo: 'Em análise', tom: 'info' },
	INCONFORME: { rotulo: 'Não conforme', tom: 'danger' },
	CONFORME: { rotulo: 'Em conformidade', tom: 'green' },
	CANCELADO: { rotulo: 'Cancelado', tom: 'neutro' },
	CREDITO_NAO_APROVADO: { rotulo: 'Crédito não aprovado', tom: 'danger' },
	AGUARDANDO_TROCA: { rotulo: 'Aguardando troca', tom: 'warn' },
}

/** `ETAPA_BANCARIA` com o fallback neutro para a etapa que o site não conhece. */
export function etapaBancaria(etapa: string): { rotulo: string; tom: TomSelo } {
	return ETAPA_BANCARIA[etapa as EtapaBancaria] ?? seloDesconhecido(etapa)
}

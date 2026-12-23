/**
 * Os textos da `G02`. Chaveados por string, e não pelos enums dos módulos, porque `shared` não
 * importa de módulo; o que chega aqui é o valor que o evento de auditoria gravou em `dados`.
 */

export const CLIENTE_SEM_NOME = 'Cliente sem nome'

const ROTULO_DOCUMENTO: Record<string, string> = {
	// task 56: vale RG, CPF ou CNH (reunião de 29/09, noite)
	RG_CPF: 'Documento de identidade (RG, CPF ou carteira de motorista)',
	COMPROVANTE_RENDA: 'Comprovante de renda',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	CERTIDAO_ESTADO_CIVIL: 'Certidão de estado civil',
	CERTIDAO_NASCIMENTO: 'Certidão de nascimento',
	EXTRATO_BANCARIO: 'Extrato bancário',
	CONTRACHEQUE: 'Contracheque',
	CARTEIRA_TRABALHO: 'Carteira de trabalho',
	IMPOSTO_RENDA: 'Declaração de imposto de renda',
	FGTS: 'Extrato do FGTS',
	/** Task 89: quem tem o nome do pedido o usa; este é o rótulo de quando ele não está à mão. */
	PERSONALIZADO: 'Documento personalizado',
}

const ROTULO_SOLICITACAO: Record<string, string> = {
	TROCA_DE_UNIDADE: 'troca de unidade',
	CANCELAMENTO: 'cancelamento',
	LIBERACAO_DE_ACESSO: 'liberação de acesso',
}

const TITULO_DO_RETORNO: Record<string, string> = {
	CONFORMIDADE: 'Em conformidade',
	INCONFORMIDADE: 'Não está em conformidade',
}

/** Tipo que ainda não tem rótulo aparece como veio — melhor que sumir da frase. */
export function rotuloDocumento(tipo: string): string {
	return ROTULO_DOCUMENTO[tipo] ?? tipo
}

export function rotuloSolicitacao(tipo: string): string {
	return ROTULO_SOLICITACAO[tipo] ?? tipo
}

export function tituloDoRetorno(tipoRetorno: string): string {
	return TITULO_DO_RETORNO[tipoRetorno] ?? 'Conformidade do financiamento'
}

/** A etapa do processo como a `G02` escreve: "em análise desde 23/08". */
const ETAPA_DO_PROCESSO: Record<string, string> = {
	DOCUMENTOS_RECEBIDOS: 'com documentos recebidos',
	ANALISE_CREDITO: 'com o crédito aprovado',
	SIMULACAO: 'em simulação',
	AGUARDANDO_ASSINATURA: 'aguardando assinatura',
	DOCUMENTACAO_ENVIADA: 'com documentação enviada',
	EM_ANALISE: 'em análise',
	INCONFORME: 'não está em conformidade',
	CONFORME: 'em conformidade',
	CANCELADO: 'cancelado',
	CREDITO_NAO_APROVADO: 'com o crédito não aprovado',
}

export function etapaDoProcesso(etapa: string): string {
	return ETAPA_DO_PROCESSO[etapa] ?? etapa
}

const DIA_E_MES = new Intl.DateTimeFormat('pt-BR', {
	day: '2-digit',
	month: '2-digit',
	timeZone: 'America/Fortaleza',
})

/** `dd/mm` no fuso de João Pessoa — é o dia que a pessoa do Hub reconhece. */
export function diaEMes(instante: Date): string {
	return DIA_E_MES.format(instante)
}

const HORA = new Intl.DateTimeFormat('pt-BR', {
	hour: '2-digit',
	minute: '2-digit',
	timeZone: 'America/Fortaleza',
})

/** "14:05", no fuso da DW: o prazo do aceite do lead (task 63). */
export function hora(instante: Date): string {
	return HORA.format(instante)
}

/** O separador da `G02`: `Jéssica Oliveira · Parque das Águas · T4 · 903`. */
export function juntar(...partes: (string | null)[]): string {
	return partes.filter((parte): parte is string => Boolean(parte)).join(' · ')
}

const ROTULO_CAMPO: Record<string, string> = {
	nome: 'nome',
	email: 'e-mail',
	telefone: 'telefone',
	endereco: 'endereço',
}

/** "e-mail", "nome e e-mail", "nome, telefone e endereço". */
export function listarCampos(campos: readonly string[]): string {
	const rotulos = campos.map(campo => ROTULO_CAMPO[campo] ?? campo)
	if (rotulos.length <= 1) return rotulos.join('')
	return `${rotulos.slice(0, -1).join(', ')} e ${rotulos.at(-1)}`
}

/** O motivo do follow-up mensal (task 71), como a `G02` e a lista o escrevem. */
const MOTIVO_DO_FOLLOW_UP: Record<string, string> = {
	CREDITO_RECUSADO: 'crédito recusado',
	CREDITO_CONDICIONADO: 'crédito condicionado',
	DESISTENCIA_PELA_PARCELA: 'desistiu pela parcela',
}

/** Motivo que ainda não tem rótulo aparece por extenso, em minúsculas, em vez de sumir da frase. */
export function motivoDoFollowUp(motivo: string): string {
	return MOTIVO_DO_FOLLOW_UP[motivo] ?? motivo.toLowerCase().replaceAll('_', ' ')
}

/** O nome de cada etapa no aviso do "Avançar para…" da gerente (21/12): lead, negociação e processo. */
const NOME_DA_ETAPA: Record<string, string> = {
	NOVO: 'Novo',
	CONTATO_PENDENTE: 'Contato pendente',
	CONTATO_REALIZADO: 'Contato realizado',
	EM_AVALIACAO: 'Em avaliação',
	INICIADA: 'Negociação iniciada',
	FINANCIAMENTO_EM_ANDAMENTO: 'Financiamento em andamento',
	CONTRATO_ASSINADO: 'Contrato assinado',
	DOCUMENTOS_RECEBIDOS: 'Documentos recebidos',
	ANALISE_CREDITO: 'Análise de crédito',
	SIMULACAO: 'Simulação',
	AGUARDANDO_ASSINATURA: 'Aguardando assinatura',
	DOCUMENTACAO_ENVIADA: 'Documentação enviada',
	EM_ANALISE: 'Em análise',
	INCONFORME: 'Não está em conformidade',
	CONFORME: 'Conformidade',
}

export function nomeDaEtapa(etapa: string): string {
	return NOME_DA_ETAPA[etapa] ?? etapa
}

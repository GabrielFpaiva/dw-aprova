/**
 * Os textos da `G02`. Chaveados por string, e não pelos enums dos módulos, porque `shared` não
 * importa de módulo; o que chega aqui é o valor que o evento de auditoria gravou em `dados`.
 */

export const CLIENTE_SEM_NOME = 'Cliente sem nome'

const ROTULO_DOCUMENTO: Record<string, string> = {
	RG_CPF: 'RG e CPF',
	COMPROVANTE_RENDA: 'Comprovante de renda',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	CERTIDAO_ESTADO_CIVIL: 'Certidão de estado civil',
	CERTIDAO_NASCIMENTO: 'Certidão de nascimento',
	EXTRATO_BANCARIO: 'Extrato bancário',
	CONTRACHEQUE: 'Contracheque',
	CARTEIRA_TRABALHO: 'Carteira de trabalho',
	IMPOSTO_RENDA: 'Declaração de imposto de renda',
	FGTS: 'Extrato do FGTS',
}

const ROTULO_SOLICITACAO: Record<string, string> = {
	TROCA_DE_UNIDADE: 'troca de unidade',
	CANCELAMENTO: 'cancelamento',
	LIBERACAO_DE_ACESSO: 'liberação de acesso',
}

const TITULO_DO_RETORNO: Record<string, string> = {
	APROVACAO: 'Financiamento aprovado',
	RECUSA: 'Financiamento recusado',
	CONTRATO_EMITIDO: 'Contrato emitido',
}

/** Tipo que ainda não tem rótulo aparece como veio — melhor que sumir da frase. */
export function rotuloDocumento(tipo: string): string {
	return ROTULO_DOCUMENTO[tipo] ?? tipo
}

export function rotuloSolicitacao(tipo: string): string {
	return ROTULO_SOLICITACAO[tipo] ?? tipo
}

export function tituloDoRetorno(tipoRetorno: string): string {
	return TITULO_DO_RETORNO[tipoRetorno] ?? 'Retorno da Caixa'
}

/** A etapa do processo como a `G02` escreve: "em análise na Caixa desde 23/08". */
const ETAPA_DO_PROCESSO: Record<string, string> = {
	DOCUMENTOS_RECEBIDOS: 'com documentos recebidos',
	SIMULACAO: 'em simulação',
	DOCUMENTACAO_ENVIADA: 'com documentação enviada à Caixa',
	EM_ANALISE: 'em análise na Caixa',
	PENDENCIA: 'com pendência',
	APROVADO: 'aprovado',
	CONTRATO_EMITIDO: 'com contrato emitido',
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

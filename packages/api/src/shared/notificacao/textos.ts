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

/** O separador da `G02`: `Jéssica Oliveira · Parque das Águas · T4 · 903`. */
export function juntar(...partes: (string | null)[]): string {
	return partes.filter((parte): parte is string => Boolean(parte)).join(' · ')
}

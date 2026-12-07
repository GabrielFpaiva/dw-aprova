/**
 * O valor que a unidade pode ter: até 10 dígitos inteiros e 2 de centavos, e mais que zero. O contrato
 * congela esse valor como VGV da venda (task 70), e o `CHECK` `negociacao_venda_positiva` recusa venda
 * de R$ 0 — a unidade de valor 0 não teria como ser vendida (review da #188).
 *
 * Sem dependência de propósito: o formulário da A10 (`packages/site/lib/hub/cadastroDoEstoque.ts`)
 * copia a regra, e o teste de lá confere contra esta.
 */
export const FORMATO_DO_VALOR_DA_UNIDADE = /^\d{1,10}(\.\d{1,2})?$/

export function valorDaUnidadeAceito(valor: string): boolean {
	return FORMATO_DO_VALOR_DA_UNIDADE.test(valor) && Number(valor) > 0
}

/**
 * A parcela "a partir de" do empreendimento (spec da Duda, D-17): até 8 dígitos inteiros, que é o que cabe em
 * `numeric(10,2)`, e mais que zero. O formulário do site copia a regra, como a do valor.
 */
export function parcelaAceita(valor: string): boolean {
	return /^\d{1,8}(\.\d{1,2})?$/.test(valor) && Number(valor) > 0
}

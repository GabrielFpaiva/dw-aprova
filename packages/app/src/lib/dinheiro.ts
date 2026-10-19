/**
 * "R$ 189.000"; com centavos só quando há centavos. O valor chega da API como texto decimal ("189000.00", o
 * `numeric(12, 2)` do empreendimento). É a regra do `dinheiro` do Hub (`site/lib/hub/formatar.ts`), copiada porque
 * o app não importa o site; o teste compara as duas.
 */
export function formatarReais(valor: string): string {
	const n = Number(valor)
	const redondo = Number.isInteger(n)
	return new Intl.NumberFormat('pt-BR', {
		style: 'currency',
		currency: 'BRL',
		minimumFractionDigits: redondo ? 0 : 2,
		maximumFractionDigits: redondo ? 0 : 2,
	})
		.format(n)
		.replace(/ /g, ' ')
}

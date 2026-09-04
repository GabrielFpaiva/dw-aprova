export enum Papel {
	CLIENTE = 'CLIENTE',
	CORRETOR = 'CORRETOR',
	CORRESPONDENTE = 'CORRESPONDENTE',
	ADMIN_IMOVEIS = 'ADMIN_IMOVEIS',
	ADMIN_GERAL = 'ADMIN_GERAL',
}

/** Perfis que operam o Hub. O cliente só usa o app. */
export const PAPEIS_INTERNOS = [
	Papel.CORRETOR,
	Papel.CORRESPONDENTE,
	Papel.ADMIN_IMOVEIS,
	Papel.ADMIN_GERAL,
] as const

/**
 * `valor in Papel` alcançaria o prototype: `'toString'` e `'constructor'` passariam por
 * papel. Como isso decide autorização a partir de um claim do token, a checagem é contra a
 * lista de valores, não contra as chaves do objeto.
 */
export function isPapel(valor: unknown): valor is Papel {
	return typeof valor === 'string' && (Object.values(Papel) as string[]).includes(valor)
}

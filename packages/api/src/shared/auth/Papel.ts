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

export function isPapel(valor: unknown): valor is Papel {
	return typeof valor === 'string' && valor in Papel
}

export enum Papel {
	CLIENTE = 'CLIENTE',
	CORRETOR = 'CORRETOR',
	CORRESPONDENTE = 'CORRESPONDENTE',
	ADMIN_IMOVEIS = 'ADMIN_IMOVEIS',
	ADMIN_GERAL = 'ADMIN_GERAL',
	/** Cuida da casa e vê todos os clientes, só leitura (spec hub-sem-admin, decisões 10 e 11). */
	DONO = 'DONO',
}

/** Perfis que operam o Hub. O cliente só usa o app. */
export const PAPEIS_INTERNOS = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.DONO] as const

/**
 * Os papéis que o Hub aceita, como tipo. `Papel` inclui `CLIENTE`, que não opera o Hub —
 * então toda entrada e toda saída de equipe fala neste, e não naquele.
 */
export type PapelInterno = (typeof PAPEIS_INTERNOS)[number]

/**
 * `valor in Papel` alcançaria o prototype: `'toString'` e `'constructor'` passariam por
 * papel. Como isso decide autorização a partir de um claim do token, a checagem é contra a
 * lista de valores, não contra as chaves do objeto.
 */
export function isPapel(valor: unknown): valor is Papel {
	return typeof valor === 'string' && (Object.values(Papel) as string[]).includes(valor)
}

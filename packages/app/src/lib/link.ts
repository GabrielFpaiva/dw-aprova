/** O teto do `codigoCorretor` na API (`VerificarCodigoInputSchema`): acima disso ela recusaria a verificação inteira. */
const MAXIMO = 16

/**
 * O `?c=` do link do corretor. A API usa o código na verificação (o cliente novo nasce com o corretor do link), então
 * ele atravessa a guarda e a entrada inteira (C1 da revisão do plano). Valor que a API recusaria vira "sem código".
 */
export function codigoDoLink(search: Record<string, unknown>): string | undefined {
	const c = search.c
	if (typeof c !== 'string') return undefined
	const limpo = c.trim()
	return limpo.length > 0 && limpo.length <= MAXIMO ? limpo : undefined
}

/**
 * As chaves das linhas da fila da B01: tipo e cliente, e um número quando o par se repete (dois
 * documentos devolvidos do mesmo cliente, dois interesses novos). A chave repetida fazia o React
 * confundir as linhas.
 */
export function chavesDaFila(itens: readonly { tipo: string; clienteId: string }[]): string[] {
	const vistas = new Map<string, number>()
	return itens.map(item => {
		const base = `${item.tipo}:${item.clienteId}`
		const vez = vistas.get(base) ?? 0
		vistas.set(base, vez + 1)
		return vez === 0 ? base : `${base}:${vez}`
	})
}

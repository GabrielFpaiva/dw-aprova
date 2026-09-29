/**
 * O caminho da B04 com a aba e a busca. A busca é da API (nome por trecho, CPF pelos dígitos): antes
 * era local, sobre as 50 linhas lidas, e comparava o CPF mascarado (anexo B, item 33).
 */
export function caminhoDaCarteira(aba: string, busca: string): string {
	const parametros = new URLSearchParams()
	if (aba !== 'TODOS') parametros.set('aba', aba)
	if (busca.trim()) parametros.set('busca', busca.trim())
	const consulta = parametros.toString()
	return `/hub/corretor/clientes${consulta ? `?${consulta}` : ''}`
}

/**
 * A busca local da B02: nome por trecho, e CPF pelos dígitos que a máscara deixa ver. Comparar o
 * texto digitado com o CPF mascarado ("•••.982.•••-••") não achava nem os dígitos visíveis quando a
 * pontuação não batia.
 */
export function casaComABusca(nome: string, cpfMascarado: string, busca: string): boolean {
	const texto = busca.trim().toLowerCase()
	if (!texto) return true
	if (nome.toLowerCase().includes(texto)) return true
	const digitos = texto.replace(/\D/g, '')
	return digitos.length > 0 && cpfMascarado.replace(/\D/g, '').includes(digitos)
}

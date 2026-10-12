import { caminhoComFiltros } from './filtrosNaUrl'

/**
 * O caminho da B04 na API com a aba, a busca e a etapa do seletor. A busca é da API (nome por
 * trecho, CPF pelos dígitos): antes era local, sobre as 50 linhas lidas, e comparava o CPF mascarado
 * (anexo B, item 33).
 */
export function caminhoDaCarteira(aba: string, busca: string, etapa?: string | null, pagina = 1): string {
	return caminhoComFiltros('/hub/corretor/clientes', {
		aba: aba === 'TODOS' ? null : aba,
		etapa,
		busca,
		// task 42: a primeira página não vai, e o caminho fica o de sempre (a chave do cache)
		pagina: pagina === 1 ? null : String(pagina),
	})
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

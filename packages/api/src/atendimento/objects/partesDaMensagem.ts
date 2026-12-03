/** A Send API do Instagram aceita texto de até 1000 bytes UTF-8 por mensagem (nota "Duda Meta"): acento conta 2. */
export const LIMITE_DA_MENSAGEM_EM_BYTES = 1000

const bytes = (texto: string) => Buffer.byteLength(texto, 'utf8')

/** O maior começo do texto que cabe no limite, sem cortar um caractere (nem um emoji) ao meio. */
function comecoQueCabe(texto: string, limite: number): string {
	let tamanho = 0
	let fim = 0
	for (const caractere of texto) {
		tamanho += bytes(caractere)
		if (tamanho > limite) break
		fim += caractere.length
	}
	return texto.slice(0, fim)
}

/**
 * Quebra o texto em mensagens que a Send API aceita. Corta na quebra de linha da segunda metade, senão no último espaço,
 * senão no meio da palavra (só a que sozinha passa do limite). As partes saem aparadas, e nenhuma vazia.
 */
export function partesDaMensagem(texto: string, limite = LIMITE_DA_MENSAGEM_EM_BYTES): string[] {
	const partes: string[] = []
	let resto = texto.trim()
	while (resto) {
		if (bytes(resto) <= limite) {
			partes.push(resto)
			break
		}
		const cabe = comecoQueCabe(resto, limite)
		const quebra = cabe.lastIndexOf('\n')
		const espaco = cabe.search(/\s\S*$/)
		const corte = quebra > cabe.length / 2 ? quebra : espaco > 0 ? espaco : cabe.length
		partes.push(resto.slice(0, corte).trim())
		resto = resto.slice(corte).trim()
	}
	return partes.filter(Boolean)
}

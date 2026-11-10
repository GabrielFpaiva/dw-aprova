/**
 * Escapa o texto que entra no HTML de um e-mail: nome, título, item e URL vêm de quem chama (às vezes digitados
 * pela pessoa) e nunca entram crus. O `&` vai primeiro, para não escapar duas vezes as entidades das outras trocas.
 */
export function escaparHtml(texto: string): string {
	return texto
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

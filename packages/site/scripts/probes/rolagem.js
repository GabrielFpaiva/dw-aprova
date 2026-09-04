/**
 * A PESSOA consegue rolar a pagina? E quanto conteudo ela alcanca?
 *
 * `overflow: hidden` no elemento que define a viewport tira a barra, a roda e o teclado,
 * mas NAO impede `window.scrollTo`. Medir so por scrollTo da falso positivo: foi o que
 * aconteceu aqui, e a /como-funciona passou como rolavel enquanto o usuario estava preso.
 * Por isso a resposta vem do overflow computado, e o scrollTo fica so como diagnostico.
 */
;(() => {
	const doc = document.documentElement
	const rolador = document.scrollingElement || doc
	const html = getComputedStyle(doc).overflowY
	const body = getComputedStyle(document.body).overflowY
	const travadoParaUsuario = html === 'hidden' || body === 'hidden'
	const transbordo = doc.scrollHeight - doc.clientHeight

	const antes = rolador.scrollTop
	window.scrollTo(0, doc.scrollHeight)
	const alcancado = rolador.scrollTop
	window.scrollTo(0, antes)

	return {
		viewport: `${innerWidth}x${innerHeight}`,
		conteudo: doc.scrollHeight,
		janela: doc.clientHeight,
		/** o que importa: a pessoa alcanca o resto da pagina? */
		rola: !travadoParaUsuario && transbordo > 1,
		/** so diagnostico — script rola mesmo com overflow hidden */
		rolaPorScript: alcancado > 0,
		alcancado,
		inalcancavel: travadoParaUsuario ? Math.max(0, transbordo) : Math.max(0, transbordo - alcancado),
		htmlOverflowY: html,
		bodyOverflowY: body,
	}
})()

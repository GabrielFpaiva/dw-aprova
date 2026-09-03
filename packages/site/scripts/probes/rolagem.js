/** A página rola? Quanto do conteúdo é alcançável? */
;(() => {
	const antes = window.scrollY
	window.scrollTo(0, 5000)
	const alcancado = window.scrollY
	window.scrollTo(0, antes)
	const doc = document.documentElement
	return {
		viewport: `${innerWidth}x${innerHeight}`,
		conteudo: doc.scrollHeight,
		janela: innerHeight,
		rola: alcancado > 0,
		alcancado,
		inalcancavel: Math.max(0, doc.scrollHeight - innerHeight - alcancado),
		htmlOverflowY: getComputedStyle(doc).overflowY,
		bodyOverflowY: getComputedStyle(document.body).overflowY,
	}
})()

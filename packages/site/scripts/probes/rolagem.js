/** A página rola? Quanto do conteúdo é alcançável? */
;(() => {
	const doc = document.documentElement
	const antes = window.scrollY
	// scrollHeight real, não uma régua fixa — uma página de 9000px passava por "quase tudo
	// inalcançável" e um FAQ curto de 360px estourava a régua com folga de sobra
	window.scrollTo(0, doc.scrollHeight)
	const alcancado = window.scrollY
	window.scrollTo(0, antes)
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

/** Nenhuma largura pode estourar a janela. Se estourar, dizer qual elemento. */
;(() => {
	const doc = document.documentElement
	const limite = doc.clientWidth + 1
	const estouros = [...document.querySelectorAll('body *')]
		.map(el => ({ el, r: el.getBoundingClientRect() }))
		.filter(({ r }) => r.width > 0 && (r.right > limite || r.left < -1))
		.slice(0, 5)
		.map(({ el, r }) => ({
			tag: el.tagName.toLowerCase(),
			classe: String(el.className || '').slice(0, 60),
			esquerda: Math.round(r.left),
			direita: Math.round(r.right),
		}))
	return {
		viewport: `${innerWidth}x${innerHeight}`,
		larguraDocumento: doc.scrollWidth,
		larguraJanela: doc.clientWidth,
		rolaHorizontal: doc.scrollWidth > limite,
		estouros,
	}
})()

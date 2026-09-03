/**
 * Alvos interativos abaixo de 48x48, dentro do <main>.
 *
 * O escopo e o <main> de proposito: os links da barra hoje nao tem min-height e isso e
 * divida anterior a estas paginas. Medir a barra aqui daria vermelho permanente e
 * ensinaria a ignorar a sonda.
 */
;(() => {
	const alvos = [...document.querySelectorAll('main a[href], main button')]
	const pequenos = alvos
		.map(el => ({ el, r: el.getBoundingClientRect() }))
		.filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 48 || r.height < 48))
		.map(({ el, r }) => ({
			texto: el.textContent.trim().slice(0, 40),
			largura: Math.round(r.width),
			altura: Math.round(r.height),
		}))
	return { total: alvos.length, pequenos }
})()

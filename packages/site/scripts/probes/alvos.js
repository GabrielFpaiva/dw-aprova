/**
 * Alvos interativos abaixo de 48x48 no conteudo da pagina.
 *
 * O escopo exclui a barra de proposito: os links de navegacao nao tem min-height e isso e
 * divida anterior a estas paginas. Medir a barra aqui daria vermelho permanente e ensinaria
 * a ignorar a sonda.
 *
 * NAO escopar por `main`: as paginas de storytelling ja foram servidas sem landmark nenhum,
 * e a sonda passou a medir zero elemento — dando "nenhum alvo pequeno" por vacuidade. Por
 * isso `total` sai no resultado: sonda que nao encontrou nada tem de parecer suspeita.
 */
;(() => {
	const raiz = document.querySelector('main, .story-page') ?? document.body
	const alvos = [...raiz.querySelectorAll('a[href], button')].filter(el => !el.closest('.barra'))
	const pequenos = alvos
		.map(el => ({ el, r: el.getBoundingClientRect() }))
		.filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 48 || r.height < 48))
		.map(({ el, r }) => ({
			texto: el.textContent.trim().slice(0, 40),
			largura: Math.round(r.width),
			altura: Math.round(r.height),
		}))
	return { escopo: raiz.tagName.toLowerCase(), total: alvos.length, pequenos }
})()

/** Dez itens, nenhuma resposta escondida, nenhuma sanfona. */
;(() => {
	const itens = [...document.querySelectorAll('.faq-item')]
	const oculta = el => {
		const resposta = el.querySelector('.faq-resposta')
		if (!resposta) return true
		const r = resposta.getBoundingClientRect()
		return r.height === 0 || getComputedStyle(resposta).visibility === 'hidden'
	}
	return {
		total: itens.length,
		respostasOcultas: itens.filter(oculta).length,
		sanfonas: document.querySelectorAll('details, [aria-expanded]').length,
		titulos: itens.map(el => el.querySelector('h3')?.textContent?.trim() ?? null),
		numeros: itens.map(el => el.querySelector('.story-item-number')?.textContent?.trim() ?? null),
		navAtiva: document.querySelector('.barra nav a[aria-current="page"]')?.textContent?.trim() ?? null,
		// a capa precisa carregar: sem ela a pagina abre com um retangulo escuro vazio
		capa: getComputedStyle(document.querySelector('.story-hero-media')).backgroundImage.slice(0, 60),
	}
})()

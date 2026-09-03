/** As seis cenas existem, estao visiveis e a ordem do DOM e a da narrativa. */
;(() => {
	const cenas = [...document.querySelectorAll('[data-cena]')]
	const visivel = el => {
		const r = el.getBoundingClientRect()
		return r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
	}
	return {
		viewport: `${innerWidth}x${innerHeight}`,
		ordem: cenas.map(el => el.dataset.cena),
		invisiveis: cenas.filter(el => !visivel(el)).map(el => el.dataset.cena),
		retratos: document.querySelectorAll('.retrato').length,
		placeholders: document.querySelectorAll('.retrato-demo').length,
		manifesto: document.querySelector('[data-cena="encontro"] h2')?.textContent?.trim() ?? null,
		ctas: [...document.querySelectorAll('main a[href*="wa.me"]')].map(a => ({
			nome: a.getAttribute('aria-label') ?? a.textContent.trim(),
			temMensagem: a.getAttribute('href').includes('text='),
		})),
		navAtiva: document.querySelector('.barra nav a[aria-current="page"]')?.textContent?.trim() ?? null,
		narrativa: document.querySelector('[data-trilho]')?.dataset.narrativa ?? 'ausente',
	}
})()

/** O mapa: capa, marcos da trilha, perfis e fecho. Tudo visivel, ordem do DOM preservada. */
;(() => {
	const marcos = [...document.querySelectorAll('[data-marco]')]
	const visivel = el => {
		const r = el.getBoundingClientRect()
		return r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
	}
	const linha = document.querySelector('.mapa-linha')
	return {
		viewport: `${innerWidth}x${innerHeight}`,
		capa: getComputedStyle(document.querySelector('.story-hero-media')).backgroundImage.slice(0, 55),
		marcos: marcos.map(el => el.querySelector('h3')?.textContent?.trim() ?? null),
		invisiveis: marcos.filter(el => !visivel(el)).map(el => el.dataset.marco),
		// no estatico todos nascem acesos; com o mapa ligado o atributo aparece
		alcancados: marcos.map(el => el.dataset.alcancado ?? 'estatico'),
		mapa: document.querySelector('.mapa-trilha')?.dataset.mapa ?? 'ausente',
		trilhaPreenchida: linha ? getComputedStyle(linha, '::after').height : null,
		retratos: document.querySelectorAll('.retrato').length,
		placeholders: document.querySelectorAll('.retrato-demo').length,
		ctas: [...document.querySelectorAll('a[href*="wa.me"]')].map(a => ({
			nome: a.getAttribute('aria-label') ?? a.textContent.trim(),
			temMensagem: a.getAttribute('href').includes('text='),
		})),
		navAtiva: document.querySelector('.barra nav a[aria-current="page"]')?.textContent?.trim() ?? null,
	}
})()

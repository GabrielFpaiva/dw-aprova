/**
 * O progresso avanca com o scroll e as variaveis por cena mudam junto.
 *
 * Mede em tres instantes porque foi assim que o bug anterior deste projeto apareceu: a
 * marcacao estava certa e o valor nao mudava.
 */
;(() => {
	const trilho = document.querySelector('[data-trilho]')
	if (!trilho) return { erro: 'trilho ausente' }
	const ler = () => {
		const s = getComputedStyle(trilho)
		return {
			progresso: s.getPropertyValue('--progresso').trim(),
			diego: s.getPropertyValue('--p-diego').trim(),
			william: s.getPropertyValue('--p-william').trim(),
			encontro: s.getPropertyValue('--p-encontro').trim(),
			casa: s.getPropertyValue('--p-casa').trim(),
			dashoffset: getComputedStyle(document.querySelector('.traco-casa path')).strokeDashoffset,
			fotoConjunta: getComputedStyle(document.querySelector('.encontro-foto')).clipPath,
		}
	}
	const quadro = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))
	return (async () => {
		window.scrollTo(0, 0)
		await quadro()
		const topo = ler()
		// o trilho comeca abaixo da barra: sem somar o deslocamento dele no documento, o fim
		// da narrativa fica fora de alcance e a sonda subnotifica o progresso
		const inicio = trilho.getBoundingClientRect().top + window.scrollY
		const alvo = trilho.getBoundingClientRect().height - innerHeight
		window.scrollTo(0, Math.round(inicio + alvo * 0.55))
		await quadro()
		const meio = ler()
		window.scrollTo(0, Math.round(inicio + alvo))
		await quadro()
		const fim = ler()
		window.scrollTo(0, 0)
		return {
			narrativa: trilho.dataset.narrativa ?? 'ausente',
			alturaTrilho: Math.round(trilho.getBoundingClientRect().height),
			topo,
			meio,
			fim,
			avancou: Number(fim.progresso) > Number(topo.progresso),
			palcoSticky: getComputedStyle(trilho.querySelector('.palco')).position,
		}
	})()
})()

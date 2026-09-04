/**
 * A trilha enche e os marcos acendem conforme a pessoa desce?
 *
 * Mede em tres posicoes porque a marcacao pode estar certa e o valor nao mudar — foi assim
 * que o bug anterior deste projeto apareceu.
 */
;(() => {
	const trilha = document.querySelector('.mapa-trilha')
	if (!trilha) return { erro: 'trilha ausente' }
	const linha = document.querySelector('.mapa-linha')
	const marcos = [...document.querySelectorAll('[data-marco]')]
	const ler = () => ({
		preenchida: getComputedStyle(linha, '::after').height,
		progresso: getComputedStyle(trilha).getPropertyValue('--p-trilha').trim(),
		acesos: marcos.filter(m => m.dataset.alcancado === 'true').length,
		casa: getComputedStyle(document.querySelector('.traco-casa path')).strokeDashoffset,
	})
	const quadro = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))
	const espera = ms => new Promise(ok => setTimeout(ok, ms))
	return (async () => {
		window.scrollTo(0, 0)
		await quadro()
		const topo = ler()
		const inicio = trilha.getBoundingClientRect().top + window.scrollY
		const alturaTrilha = trilha.getBoundingClientRect().height
		window.scrollTo(0, Math.round(inicio + alturaTrilha * 0.5))
		await quadro()
		await espera(700)
		const meio = ler()
		// rola ate o ULTIMO marco ficar na tela, e nao ate o fim do trilho: saltar para o fim
		// deixa o ultimo marco acima da viewport e ele nunca entra na faixa do observador —
		// o que e artefato do salto, nao defeito da pagina
		const ultimo = marcos[marcos.length - 1]
		window.scrollTo(0, Math.round(ultimo.getBoundingClientRect().top + window.scrollY - innerHeight * 0.35))
		await quadro()
		await espera(1800)
		const fim = ler()
		window.scrollTo(0, 0)
		return { mapa: trilha.dataset.mapa ?? 'ausente', totalMarcos: marcos.length, topo, meio, fim }
	})()
})()

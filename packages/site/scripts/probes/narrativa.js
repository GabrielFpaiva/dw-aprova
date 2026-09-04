/**
 * A cena do encontro reage ao scroll?
 *
 * Mede os dois efeitos da cena 4 que o `mapa.js` não cobre: o traço da casa, que se desenha
 * quando o marco é alcançado, e a foto conjunta, que entra junto. Em três instantes, porque
 * foi assim que o bug anterior deste projeto apareceu: a marcação estava certa e o valor não
 * mudava.
 *
 * A versão anterior desta sonda procurava `[data-trilho]` e variáveis por cena
 * (`--p-diego`, `--p-william`, `--p-casa`), que existiam no plano e não sobreviveram à
 * implementação: a página é construída com `.mapa-trilha`, `--p-trilha` e `[data-marco]`.
 * Ela devolvia `{ erro: 'trilho ausente' }` antes de medir qualquer coisa.
 */
;(() => {
	const trilha = document.querySelector('.mapa-trilha')
	if (!trilha) return { erro: 'trilha ausente' }

	const traco = document.querySelector('.traco-casa path')
	const foto = document.querySelector('.encontro-foto')
	if (!traco || !foto) return { erro: 'cena do encontro ausente' }

	const marcoDaCasa = traco.closest('[data-marco]')

	const ler = () => ({
		progresso: getComputedStyle(trilha).getPropertyValue('--p-trilha').trim(),
		alcancado: marcoDaCasa?.dataset.alcancado ?? 'ausente',
		dashoffset: getComputedStyle(traco).strokeDashoffset,
		opacidadeFoto: getComputedStyle(foto).opacity,
	})

	const quadro = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))

	return (async () => {
		window.scrollTo(0, 0)
		await quadro()
		const topo = ler()

		// a trilha começa abaixo da barra: sem somar o deslocamento dela no documento, o fim
		// da cena fica fora de alcance e a sonda subnotifica o progresso
		const inicio = trilha.getBoundingClientRect().top + window.scrollY
		const alcance = trilha.getBoundingClientRect().height - innerHeight

		window.scrollTo(0, Math.round(inicio + alcance * 0.55))
		await quadro()
		const meio = ler()

		window.scrollTo(0, Math.round(inicio + alcance))
		await quadro()
		const fim = ler()

		window.scrollTo(0, 0)

		return {
			alturaTrilha: Math.round(trilha.getBoundingClientRect().height),
			topo,
			meio,
			fim,
			avancou: Number(fim.progresso) > Number(topo.progresso),
			casaDesenhou: Number(fim.dashoffset) < Number(topo.dashoffset),
		}
	})()
})()

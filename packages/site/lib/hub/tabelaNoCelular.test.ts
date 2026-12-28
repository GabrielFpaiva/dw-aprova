import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const css = readFileSync(join(import.meta.dir, '../../components/hub/catalogo.css'), 'utf8')

/** O bloco de uma `@media` pelo começo exato do cabeçalho, com as chaves balanceadas. */
function blocos(cabecalho: string): string[] {
	const achados: string[] = []
	let i = css.indexOf(cabecalho)
	while (i !== -1) {
		const abre = css.indexOf('{', i)
		let profundidade = 0
		let fim = abre
		for (; fim < css.length; fim++) {
			if (css[fim] === '{') profundidade++
			else if (css[fim] === '}' && --profundidade === 0) break
		}
		achados.push(css.slice(abre, fim + 1))
		i = css.indexOf(cabecalho, fim)
	}
	return achados
}

/**
 * Task 91 (reunião de 08/10): no celular a tabela vira cartões em vez de rolar de lado (era o item 11 do
 * anexo B). As regras moram só na media query de 900 px; fora dela, nada muda no desktop.
 */
describe('hub · tabela no celular', () => {
	const celular = blocos('@media (max-width: 900px) {').join('\n')

	it('a linha vira cartão dentro da media query de 900 px', () => {
		expect(celular).toMatch(/\.dwhub-tabela-linha\s*\{[^}]*flex-direction:\s*column/)
		expect(celular).toMatch(/content:\s*attr\(data-rotulo\)/)
	})

	/**
	 * Revisão da #224: o leitor de tela já anuncia o cabeçalho da coluna (o `thead` só sai da vista). O
	 * rótulo desenhado pelo `::before` leva texto alternativo vazio, para não ser lido duas vezes; a
	 * declaração sem ele fica antes, para o navegador que não entende a barra.
	 */
	it('o rótulo desenhado não é lido de novo pelo leitor de tela', () => {
		expect(celular).toMatch(/content:\s*attr\(data-rotulo\);[^}]*content:\s*attr\(data-rotulo\)\s*\/\s*""/)
	})

	it('a tabela não rola mais de lado', () => {
		expect(celular).not.toMatch(/\.dwhub-tabela\s*\{[^}]*overflow-x:\s*auto/)
	})

	it('o rótulo e o cartão não vazam para o desktop', () => {
		const foraDaMedia = blocos('@media (max-width: 900px) {').reduce(
			(resto, bloco) => resto.replace(bloco, ''),
			css,
		)
		expect(foraDaMedia).not.toContain('attr(data-rotulo)')
	})
})

/** As regras de um trecho de CSS, sem comentário: o seletor inteiro (a vírgula de `:not(a, b)` não parte) e o corpo. */
function regras(trecho: string): { seletor: string; corpo: string }[] {
	const semComentario = trecho.replace(/\/\*[\s\S]*?\*\//g, '')
	return [...semComentario.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, seletor, corpo]) => ({
		seletor: (seletor ?? '').trim(),
		corpo: (corpo ?? '').trim(),
	}))
}

/**
 * 125-C (D-8, C-18): o cartão pelos papéis de coluna é opt-in. A `Tabela` marca a `<table>` com
 * `data-com-papeis` quando alguma coluna declara `papel`; o rótulo desenhado (`::before`) é do cartão de
 * rótulo e valor e não vale nessa tabela. As duas perguntas abaixo são a mesma montagem (as regras do
 * `::before` de rótulo, dentro da media query) com a tabela trocada: uma só prova o "não" porque a outra
 * dá o "sim".
 */
describe('hub · tabela no celular · o cartão pelos papéis (125-C)', () => {
	const celular = regras(blocos('@media (max-width: 900px) {').join('\n'))
	const doRotulo = celular.filter(r => /content:\s*attr\(data-rotulo\)/.test(r.corpo))

	/** O seletor casa o `td` de uma tabela com (ou sem) `data-com-papeis`? Só as duas formas que o CSS usa. */
	const casaNaTabela = (seletor: string, comPapeis: boolean) =>
		comPapeis
			? !seletor.includes(':not([data-com-papeis])')
			: !seletor.replace(':not([data-com-papeis])', '').includes('[data-com-papeis]')

	it('o cartão com papéis não tem rótulo', () => {
		expect(doRotulo.length).toBeGreaterThan(0)
		expect(doRotulo.filter(r => casaNaTabela(r.seletor, true))).toEqual([])
	})

	it('o cartão sem papéis continua com rótulo', () => {
		const casam = doRotulo.filter(r => casaNaTabela(r.seletor, false))
		expect(casam).toHaveLength(1)
		expect(casam[0]?.seletor).toContain('td[data-rotulo]:not([data-titulo], [data-acoes])::before')
	})

	it('a grade dos papéis só vale na tabela com data-com-papeis', () => {
		const dosPapeis = celular.filter(r => r.seletor.includes('data-papel'))
		expect(dosPapeis.length).toBeGreaterThan(0)
		expect(dosPapeis.filter(r => !r.seletor.includes('.dwhub-tabela[data-com-papeis]'))).toEqual([])
	})

	it('o toque de 44 px só vale no cartão com papéis', () => {
		// a esteira (task 130.2) e a aba Duda (130.5) não são tabela: a regra só delas fica de fora, a lista que mistura seletores não
		const soDaEsteira = (seletor: string) =>
			seletor.split(/,(?![^()]*\))/).every(s => /\.dwhub-(esteira|duda)/.test(s))
		const de44 = celular.filter(r => /min-(height|width):\s*44px/.test(r.corpo) && !soDaEsteira(r.seletor))
		expect(de44.length).toBeGreaterThanOrEqual(3)
		expect(de44.filter(r => !r.seletor.includes('.dwhub-tabela[data-com-papeis]'))).toEqual([])
	})

	it('o papel de uma célula vazia sai da grade, sem deixar o espaço de uma linha', () => {
		const vazia = celular.find(r => r.seletor.includes('td[data-papel]:empty'))
		expect(vazia?.corpo).toMatch(/display:\s*none/)
	})

	it('a faixa da linha urgente fica na borda esquerda do cartão, como no desktop', () => {
		const faixa = celular.find(r => r.seletor.includes('data-urgente'))
		expect(faixa?.corpo).toMatch(/box-shadow:\s*inset 3px 0 0 var\(--danger\)/)
	})

	it('a ação principal, o ⋯ e os itens do menu têm 44 px de toque', () => {
		const alvo = (parte: string) =>
			celular.find(r => r.seletor.includes(parte) && /min-height:\s*44px/.test(r.corpo))
		expect(alvo('td[data-papel="acao"] :is(.dwhub-link')).toBeDefined()
		expect(alvo('.dwhub-menu-da-linha-gatilho')).toBeDefined()
		expect(alvo('[data-slot="menu-da-linha-item"]')).toBeDefined()
	})

	/**
	 * Tablet em paisagem a 1024 px: a A02 e a B02 são tabela (a media de 900 px não vale), mas o toque é
	 * grosso. O ⋯ e os itens do menu entram na lista `(pointer: coarse)` dos alvos de toque (item 66), sem
	 * escopo de papel: o ⋯ só existe nas listas com papel.
	 */
	it('o ⋯ tem 44 px de toque com ponteiro grosso', () => {
		const grosso = regras(blocos('@media (pointer: coarse) {').join('\n'))
		const gatilho = grosso.find(
			r =>
				r.seletor.includes('.dwhub-menu-da-linha-gatilho') &&
				/min-width:\s*44px/.test(r.corpo) &&
				/min-height:\s*44px/.test(r.corpo),
		)
		const item = grosso.find(
			r => r.seletor.includes('[data-slot="menu-da-linha-item"]') && /min-height:\s*44px/.test(r.corpo),
		)
		expect(gatilho).toBeDefined()
		expect(item).toBeDefined()
	})
})

/**
 * 125-D3 (C-23): a caixa alta é do cabeçalho da tabela. O rótulo que o celular desenha em cada célula (`::before`) é o
 * `data-rotulo`, que a `Tabela` põe em frase (`rotuloDoCartao`, só nas tabelas sem `papel`). O CSS não muda a caixa: nem
 * `uppercase` nem `lowercase` (o `lowercase` puro deixaria "CPF" como "cpf").
 */
describe('hub · o rótulo do cartão sem caixa alta (125-D3, C-23)', () => {
	const celular = regras(blocos('@media (max-width: 900px) {').join('\n'))
	const doRotulo = celular.filter(r => /::before$/.test(r.seletor) && /attr\(data-rotulo\)/.test(r.corpo))

	it('o rótulo do cartão de rótulo e valor não muda a caixa pelo CSS: a frase vem do data-rotulo', () => {
		expect(doRotulo).toHaveLength(1)
		expect(doRotulo[0]?.corpo).not.toMatch(/text-transform/)
	})
})

/**
 * 125-D3 (C-22, C-23, D-14): sem o `Painel`, a região da lista (`dwhub-lista-da-tela`) leva a nota e o cartão da tabela
 * (`dwhub-lista-da-tela-cartao`). O `thead` das quatro listas prende só a partir de 1440 px: `position: sticky` não
 * prende dentro de um ancestral com `overflow` que não seja `visible` ou `clip`. Entre 901 e 1439 px o cartão rola de
 * lado (a regra da #101, que era do painel) e o `thead` não prende.
 */
describe('hub · o cabeçalho da lista preso só a partir de 1440 px (125-D3, D-14)', () => {
	const semComentario = css.replace(/\/\*[\s\S]*?\*\//g, '')
	const foraDasMedias = blocos('@media').reduce((resto, bloco) => resto.replace(bloco, ''), semComentario)
	const doCartao = /(?:^|\n)\.dwhub-lista-da-tela-cartao\s*\{([^}]*)\}/.exec(foraDasMedias)?.[1] ?? ''
	const daRegiao = /(?:^|\n)\.dwhub-lista-da-tela\s*\{([^}]*)\}/.exec(foraDasMedias)?.[1] ?? ''
	const de1440 = regras(blocos('@media (min-width: 1440px) {').join('\n'))
	const doTablet = regras(blocos('@media (min-width: 901px) and (max-width: 1439px) {').join('\n'))
	const overflowsDe = (corpo: string) =>
		[...corpo.matchAll(/overflow(?:-[xy])?:\s*([a-z-]+)/g)].map(m => m[1])

	it('o thead das quatro listas prende no topo dentro da media de 1440 px, e em nenhum outro lugar', () => {
		const preso = de1440.filter(r => /\.dwhub-lista-da-tela-cartao\s[^,{]*thead/.test(r.seletor))
		expect(preso).toHaveLength(1)
		expect(preso[0]?.corpo).toMatch(/position:\s*sticky/)
		expect(preso[0]?.corpo).toMatch(/top:\s*0(?![\d.])/)
		expect(semComentario.match(/position:\s*sticky/g)).toHaveLength(1)
	})

	it('nenhum ancestral do thead prende o sticky: a região e o cartão só têm overflow clip ou visible', () => {
		expect(doCartao).not.toBe('')
		expect(daRegiao).not.toBe('')
		expect(overflowsDe(doCartao)).toEqual(['clip'])
		expect(overflowsDe(daRegiao)).toEqual([])
		for (const regra of de1440.filter(r => r.seletor.includes('.dwhub-lista-da-tela'))) {
			for (const valor of overflowsDe(regra.corpo)) expect(['clip', 'visible']).toContain(valor)
		}
	})

	it('entre 901 e 1439 px o cartão rola de lado e o thead não prende', () => {
		const rola = doTablet.find(r => r.seletor === '.dwhub-lista-da-tela-cartao')
		expect(rola?.corpo).toMatch(/overflow-x:\s*auto/)
		expect(doTablet.filter(r => /thead/.test(r.seletor))).toEqual([])
		// a regra da #101 era do painel e morreu com ele; o mínimo de 925 px segue só na tabela da B02
		expect(semComentario).not.toContain(':has(> .dwhub-painel-corpo > .dwhub-fila-de-leads)')
		const minimo = doTablet.find(r => r.seletor === '.dwhub-fila-de-leads > .dwhub-tabela')
		expect(minimo?.corpo).toMatch(/min-width:\s*925px/)
	})
})

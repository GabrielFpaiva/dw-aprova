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
		const de44 = celular.filter(r => /min-(height|width):\s*44px/.test(r.corpo))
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

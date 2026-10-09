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

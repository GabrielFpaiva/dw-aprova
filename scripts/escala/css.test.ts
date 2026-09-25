import { describe, expect, it } from 'bun:test'
import { blocoDeTokens, gravarBlocoDeTokens, sobrasNoCss, tokenizarCss } from './css'

describe('escala · CSS', () => {
	it('troca o px da tabela por variável em font-size, gap e padding', () => {
		const { saida, trocas } = tokenizarCss(
			'.a {\n\tfont-size: 14px;\n\tgap: 12px;\n\tpadding: 20px 24px;\n\tpadding-top: 8px;\n}\n',
		)
		expect(saida).toBe(
			'.a {\n\tfont-size: var(--texto-3);\n\tgap: var(--espaco-4);\n\tpadding: var(--espaco-10) var(--espaco-12);\n\tpadding-top: var(--espaco-1);\n}\n',
		)
		expect(trocas).toBe(5)
	})

	it('deixa como está o px fora da tabela e as outras propriedades', () => {
		const css =
			'.b {\n\tpadding: 0 5px;\n\tpadding: 13px 40px;\n\twidth: 14px;\n\tborder-radius: 12px;\n\tgap: 2px;\n}\n'
		expect(tokenizarCss(css).saida).toBe(
			'.b {\n\tpadding: 0 5px;\n\tpadding: var(--espaco-5) 40px;\n\twidth: 14px;\n\tborder-radius: 12px;\n\tgap: 2px;\n}\n',
		)
	})

	it('troca também o fallback de uma variável de respiro', () => {
		expect(tokenizarCss('\tpadding: var(--tabela-respiro, 13px) 20px;\n').saida).toBe(
			'\tpadding: var(--tabela-respiro, var(--espaco-5)) var(--espaco-10);\n',
		)
	})

	it('rodar de novo não muda nada', () => {
		const uma = tokenizarCss('.a {\n\tfont-size: 14px;\n\tpadding: 0 18px;\n}\n').saida
		expect(tokenizarCss(uma)).toEqual({ saida: uma, trocas: 0 })
	})

	it('aponta o que sobrou de px da tabela', () => {
		expect(sobrasNoCss('.a {\n\tgap: 12px;\n\tgap: var(--espaco-4);\n\tgap: 2px;\n}\n')).toEqual([
			'gap: 12px',
		])
	})

	it('o bloco de tokens tem os 32, com o valor do modo', () => {
		const antes = blocoDeTokens('antes')
		expect(antes).toContain('\t--texto-3: 14px;')
		expect(antes).toContain('\t--espaco-16: 32px;')
		expect(blocoDeTokens('depois')).toContain('\t--texto-3: 16px;')
		expect(antes.split('\n').filter(l => l.includes('--'))).toHaveLength(32)
	})

	it('grava o bloco dentro do :root e substitui o que já estava', () => {
		const base = ':root {\n\t--navy: #12284c;\n}\n'
		const uma = gravarBlocoDeTokens(base, 'antes')
		expect(uma).toContain('/* escala:inicio */')
		expect(uma.indexOf('/* escala:fim */')).toBeLessThan(uma.lastIndexOf('}'))
		const duas = gravarBlocoDeTokens(uma, 'depois')
		expect(duas.match(/escala:inicio/g)).toHaveLength(1)
		expect(duas).toContain('\t--texto-3: 16px;')
	})

	it('margin que faz as vezes de gap também entra na escala', () => {
		const { saida, trocas } = tokenizarCss(
			'.a {\n\tmargin-bottom: 26px;\n\tmargin: 26px 0 0;\n\tmargin: 0 auto;\n\tmargin-top: 4px;\n}\n',
		)
		expect(saida).toBe(
			'.a {\n\tmargin-bottom: var(--espaco-13);\n\tmargin: var(--espaco-13) 0 0;\n\tmargin: 0 auto;\n\tmargin-top: 4px;\n}\n',
		)
		expect(trocas).toBe(2)
	})
})

import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { Botao } from './Botao'

/**
 * Task 106.9 (§3, "Duas ações da mesma tela em voo"): com uma ação a caminho, a outra da mesma tela fica
 * sem ação, anunciada por `aria-disabled` e sem o `disabled` nativo, que tiraria o foco de quem está nela.
 */
describe('Botao · sem ação enquanto outra está em voo', () => {
	it('inerte: aria-disabled, sem girar e sem o disabled nativo', () => {
		const html = renderToStaticMarkup(
			<Botao variante="secundario" inerte>
				Sair
			</Botao>,
		)
		expect(html).toContain('aria-disabled="true"')
		expect(html).not.toContain('aria-busy')
		expect(html).not.toContain('dwhub-girando')
		expect(html).not.toMatch(/\sdisabled=""/)
	})

	it('sem inerte nem carregando, nada disso', () => {
		const html = renderToStaticMarkup(<Botao variante="secundario">Sair</Botao>)
		expect(html).not.toContain('aria-disabled')
		expect(html).not.toContain('aria-busy')
	})
})

/**
 * A pista visual do botão inerte: cursor de quem não clica e sem o `:hover`/`:active` de clique. Vai num
 * seletor condicionado ao `aria-disabled`, nunca na classe de todos os botões (lista de revisão §5, "Pista
 * visual no seletor base").
 */
describe('Botao · a pista visual do inerte, no catálogo', () => {
	const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
	const regras = (seletor: RegExp) =>
		[...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
			.filter(([, s]) => seletor.test(s))
			.map(([, s, corpo]) => ({ seletor: s.trim(), corpo }))

	it('o inerte (aria-disabled sem aria-busy) tem cursor default', () => {
		const inerte = regras(/\.dwhub-botao\[aria-disabled="true"\]:not\(\[aria-busy="true"\]\)/)
		expect(inerte.some(r => /cursor:\s*default/.test(r.corpo))).toBe(true)
	})

	it('o :hover e o :active de clique não valem no aria-disabled', () => {
		for (const estado of [':hover', ':active']) {
			const doClique = regras(new RegExp(`\\.dwhub-botao[^,{]*${estado}`))
			expect(doClique.length).toBeGreaterThan(0)
			for (const { seletor } of doClique) expect(seletor).toContain(':not([aria-disabled="true"])')
		}
	})

	it('o cursor default não entra na classe base', () => {
		for (const { corpo } of regras(/^\s*\.dwhub-botao\s*$/)) expect(corpo).not.toMatch(/cursor:\s*default/)
	})
})

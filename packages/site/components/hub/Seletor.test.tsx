import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Filter } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Seletor } from './Seletor'

const opcoes = [
	{ id: '', rotulo: 'Todas as origens' },
	{ id: 'INSTAGRAM', rotulo: 'Instagram' },
]

/** O gatilho de hoje, sem `ativo`: a 125-A não muda o HTML dos 13 usos que não ligam o filtro. */
const FUNIL =
	'<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-funnel lucide-filter dwhub-seletor-icone" aria-hidden="true"><path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"></path></svg>'
const SETA =
	'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down dwhub-seletor-seta" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>'
const GATILHO_DE_HOJE = `<div class="dwhub-seletor-raiz" data-variante="padrao"><button type="button" class="dwhub-seletor" data-slot="seletor" data-variante="padrao" aria-label="Filtrar por origem: Todas as origens" aria-haspopup="listbox" aria-expanded="false">${FUNIL}Todas as origens${SETA}</button></div>`

describe('Seletor · ativo (125-A, C-1)', () => {
	it('sem ativo, o gatilho é o de hoje', () => {
		const html = renderToStaticMarkup(
			<Seletor icone={Filter} rotulo="Todas as origens" nome="Filtrar por origem" opcoes={opcoes} />,
		)
		expect(html).toBe(GATILHO_DE_HOJE)
	})

	it('ativo falso é o mesmo HTML de sem ativo', () => {
		const sem = renderToStaticMarkup(
			<Seletor icone={Filter} rotulo="Todas as origens" nome="Filtrar por origem" opcoes={opcoes} />,
		)
		const falso = renderToStaticMarkup(
			<Seletor
				icone={Filter}
				rotulo="Todas as origens"
				nome="Filtrar por origem"
				opcoes={opcoes}
				ativo={false}
			/>,
		)
		expect(falso).toBe(sem)
	})

	it('com ativo, o gatilho leva data-ativo e o nome diz filtro ligado', () => {
		const html = renderToStaticMarkup(
			<Seletor icone={Filter} rotulo="Instagram" nome="Origem" opcoes={opcoes} escolhido="INSTAGRAM" ativo />,
		)
		expect(html).toContain('data-ativo=""')
		expect(html).toContain('aria-label="Origem: Instagram, filtro ligado"')
	})

	it('com ativo e sem nome, o nome é o rótulo e diz filtro ligado', () => {
		const html = renderToStaticMarkup(<Seletor icone={Filter} rotulo="Últimos 7 dias" ativo />)
		expect(html).toContain('data-ativo=""')
		expect(html).toContain('aria-label="Últimos 7 dias, filtro ligado"')
	})
})

describe('Seletor · o hover não apaga o filtro ligado (125-A, C-1)', () => {
	const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

	/** Cada seletor (da lista separada por vírgula) das regras que casam o gatilho `.dwhub-seletor` com `:hover`. */
	const hoversDoSeletor = [...css.matchAll(/([^{}]+)\{/g)]
		.flatMap(([, lista]) => (lista ?? '').split(','))
		.map(seletor => seletor.trim())
		.filter(seletor => /\.dwhub-seletor(?![\w-])/.test(seletor) && seletor.includes(':hover'))

	it('o hover do seletor não apaga o fundo do filtro ligado', () => {
		expect(hoversDoSeletor.length).toBeGreaterThan(0)
		for (const seletor of hoversDoSeletor) expect(seletor).toContain(':not([data-ativo])')
	})
})

import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Abas, abaPelaTecla } from './Abas'

const IDS = ['jornada', 'documentos', 'historico']

/**
 * Abas no padrão ARIA (P2 da frente N2 no anexo B da supertask de 29/09): o Tab entra só na aba
 * ativa, e as setas, o Home e o End trocam de aba.
 */
describe('hub · Abas pelo teclado', () => {
	it('as setas andam para os lados e dão a volta', () => {
		expect(abaPelaTecla(IDS, 'jornada', 'ArrowRight')).toBe('documentos')
		expect(abaPelaTecla(IDS, 'historico', 'ArrowRight')).toBe('jornada')
		expect(abaPelaTecla(IDS, 'jornada', 'ArrowLeft')).toBe('historico')
	})

	it('Home e End vão à primeira e à última', () => {
		expect(abaPelaTecla(IDS, 'documentos', 'Home')).toBe('jornada')
		expect(abaPelaTecla(IDS, 'documentos', 'End')).toBe('historico')
	})

	it('outra tecla não troca', () => {
		expect(abaPelaTecla(IDS, 'documentos', 'Enter')).toBeNull()
	})

	it('só a aba ativa entra no Tab', () => {
		const html = renderToStaticMarkup(
			<Abas abas={IDS.map(id => ({ id, rotulo: id }))} ativa="documentos" aoTrocar={() => {}} />,
		)
		expect(html.match(/tabindex="0"/g)).toHaveLength(1)
		expect(html.match(/tabindex="-1"/g)).toHaveLength(2)
		expect(html).toMatch(/aria-selected="true"[^>]*tabindex="0"|tabindex="0"[^>]*aria-selected="true"/)
	})
})

/** Anexo B, P2 da frente A8: o sublinhado é um só, na aba ativa, e desliza pelo `layoutId`. */
describe('hub · o sublinhado das Abas', () => {
	it('só a aba ativa tem o sublinhado', () => {
		const html = renderToStaticMarkup(<Abas abas={IDS.map(id => ({ id, rotulo: id }))} ativa="documentos" />)
		expect(html.match(/dwhub-aba-sublinhado/g)?.length).toBe(1)
		expect(html).toMatch(/data-aba="documentos"[^>]*>documentos<span class="dwhub-aba-sublinhado"/)
	})
})

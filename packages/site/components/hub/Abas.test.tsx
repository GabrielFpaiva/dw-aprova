import { describe, expect, it, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Abas, abaPelaTecla, bordasDaLista, focarAba, trazerAAbaAVista } from './Abas'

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

/**
 * 125-A, C-7: a 390 px a lista de abas rola de lado dentro dela. A aba ativa entra na vista mexendo só no
 * `scrollLeft` da lista: o `scrollIntoView` e o `focus()` sem `preventScroll` rolariam a página junto.
 */
describe('hub · as Abas a 390 px', () => {
	// a lista começa em x = 16 e mostra 358 px de 900
	const lista = (scrollLeft: number) => ({
		scrollLeft,
		clientWidth: 358,
		scrollWidth: 900,
		getBoundingClientRect: () => ({ left: 16 }),
	})
	const aba = (left: number, width: number) => ({
		getBoundingClientRect: () => ({ left, width }),
		focus: mock((_?: FocusOptions) => {}),
		scrollIntoView: mock(() => {}),
	})

	it('a aba ativa entra na vista sem rolar a página', () => {
		// "Recuperado" em x = 700, fora da vista à direita: a lista rola até ela caber, com a faixa esmaecida de folga
		const rolada = lista(0)
		const recuperado = aba(700, 120)
		focarAba(rolada, recuperado)
		expect(recuperado.focus).toHaveBeenCalledWith({ preventScroll: true })
		expect(recuperado.scrollIntoView).not.toHaveBeenCalled()
		expect(rolada.scrollLeft).toBe(700 - 16 + 120 + 24 - 358)

		// de volta à primeira, que agora está à esquerda, fora da vista
		const todos = aba(16 - rolada.scrollLeft, 80)
		trazerAAbaAVista(rolada, todos)
		expect(rolada.scrollLeft).toBe(0)
		expect(todos.scrollIntoView).not.toHaveBeenCalled()

		// já à vista: a lista fica onde está
		const parada = lista(100)
		trazerAAbaAVista(parada, aba(200, 80))
		expect(parada.scrollLeft).toBe(100)
	})

	it('a borda esmaece só do lado em que a lista corta abas', () => {
		expect(bordasDaLista({ scrollLeft: 0, scrollWidth: 900, clientWidth: 358 })).toEqual({
			antes: false,
			depois: true,
		})
		expect(bordasDaLista({ scrollLeft: 300, scrollWidth: 900, clientWidth: 358 })).toEqual({
			antes: true,
			depois: true,
		})
		expect(bordasDaLista({ scrollLeft: 542, scrollWidth: 900, clientWidth: 358 })).toEqual({
			antes: true,
			depois: false,
		})
		// cabe inteira (o desktop): nada esmaece
		expect(bordasDaLista({ scrollLeft: 0, scrollWidth: 358, clientWidth: 358 })).toEqual({
			antes: false,
			depois: false,
		})
	})
})

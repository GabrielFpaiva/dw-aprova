import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Botao } from './Botao'

describe('Botao', () => {
	/** Task 108: o primário é verde chapado (`$green-dark` do pen), sem o degradê lima → verde. */
	it('o primário é chapado, sem degradê', () => {
		const html = renderToStaticMarkup(<Botao>Continuar</Botao>)
		expect(html).toContain('bg-green-dark')
		expect(html).not.toContain('bg-cta')
	})
})

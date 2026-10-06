import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { WHATSAPP } from '@/lib/conteudo'
import { Passos } from './Passos'
import { QuemAtende } from './QuemAtende'

describe('Passos e QuemAtende', () => {
	it('Passos leva a /como-funciona e esconde a seta do leitor de tela', () => {
		const html = renderToStaticMarkup(<Passos />)
		expect(html).toContain('href="/como-funciona"')
		expect(html).toContain(`href="${WHATSAPP}"`)
		expect(html).toContain('<span aria-hidden="true">→</span>')
		expect(html).not.toMatch(/→(?!<\/span>)/)
	})

	it('QuemAtende leva a /colaboradores e esconde a seta do leitor de tela', () => {
		const html = renderToStaticMarkup(<QuemAtende />)
		expect(html).toContain('href="/colaboradores"')
		expect(html).toContain('<span aria-hidden="true">→</span>')
		expect(html).toContain('alt=""')
	})
})

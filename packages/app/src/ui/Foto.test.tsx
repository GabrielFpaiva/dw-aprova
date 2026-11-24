import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Foto } from './Foto'

describe('Foto', () => {
	it('enquanto a foto baixa, o lugar dela fica no tom de espera, não em branco', () => {
		const html = renderToStaticMarkup(<Foto src="https://fotos/1.jpg" className="h-42 w-full" />)
		expect(html).toMatch(/<img[^>]*class="[^"]*bg-ph-warm/)
	})

	it('decodifica fora da rolagem (decoding="async")', () => {
		const html = renderToStaticMarkup(<Foto src="https://fotos/1.jpg" className="h-42 w-full" />)
		expect(html).toContain('decoding="async"')
	})
})

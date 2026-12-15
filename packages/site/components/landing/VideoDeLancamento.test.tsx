import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { escolherFonte, VideoDeLancamento } from './VideoDeLancamento'

describe('VideoDeLancamento', () => {
	it('escolherFonte usa o vertical só se estreito e se existir', () => {
		const h = 'h.mp4'
		const v = 'v.mp4'
		expect(escolherFonte({ estreito: true, vertical: v, horizontal: h })).toBe(v)
		expect(escolherFonte({ estreito: false, vertical: v, horizontal: h })).toBe(h)
		expect(escolherFonte({ estreito: true, horizontal: h })).toBe(h)
		expect(escolherFonte({ estreito: false, horizontal: h })).toBe(h)
	})

	it('sem a env não renderiza nada', () => {
		expect(renderToStaticMarkup(<VideoDeLancamento url={undefined} />)).toBe('')
	})

	it('com a env renderiza o dialog fechado, mudo, com legenda e sem baixar nada', () => {
		const html = renderToStaticMarkup(
			<VideoDeLancamento
				url="https://v.test/a.mp4"
				verticalUrl="https://v.test/v.mp4"
				legendaUrl="https://v.test/a.vtt"
			/>,
		)
		expect(html).toContain('<dialog')
		expect(html).not.toContain('open=""')
		expect(html).toContain('aria-labelledby="video-titulo"')
		expect(html).toContain('muted=""')
		expect(html).toContain('playsInline')
		expect(html).toContain('preload="none"')
		expect(html).not.toContain('<track') // a legenda só entra com o dialog aberto (coberto no e2e)
		expect(html).not.toContain('<source')
		expect(html).not.toContain('v.test/a.mp4')
		expect(html).not.toContain('v.test/v.mp4')
		expect(html).toContain('Ligar som')
		expect(html).toContain('aria-label="Fechar vídeo"')
	})
})

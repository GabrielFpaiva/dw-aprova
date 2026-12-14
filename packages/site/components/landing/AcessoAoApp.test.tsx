import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { linksDoAcesso } from '@/lib/acessoAoApp'
import { APP } from '@/lib/app'
import { AcessoAoApp } from './AcessoAoApp'

describe('AcessoAoApp', () => {
	it('é a seção #baixar da home: aberta a todos, com as três telas do app e os três links, sem formulário', () => {
		const html = renderToStaticMarkup(<AcessoAoApp />)
		const texto = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
		expect(html).toContain('id="baixar"')
		expect(html).toContain('aria-labelledby="acesso-titulo"')
		for (const item of APP.itens) {
			expect(texto).toContain(item.titulo)
			expect(html).toContain(`alt="${item.tela.alt.replace(/"/g, '&quot;')}"`)
		}
		for (const href of Object.values(linksDoAcesso())) expect(html).toContain(`href="${href}"`)
		expect(html).not.toContain('<form')
	})

	it('os botões das lojas ficam fora da cascata: nenhum nasce escondido', () => {
		const html = renderToStaticMarkup(<AcessoAoApp />)
		const cascata = html.match(/<ul[^>]*data-mv="escalona"[\s\S]*?<\/ul>/)?.[0] ?? ''
		expect(cascata).not.toBe('')
		expect(cascata).not.toContain('Baixar na')
	})
})

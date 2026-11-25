import { describe, expect, it } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import PaginaDeExcluirConta from '../app/(marketing)/excluir-conta/page'
import { WHATSAPP } from './conteudo'
import { ROTAS_PUBLICAS } from './site'

/** O Google Play pede um link na web para pedir a exclusão da conta sem instalar o app (Segurança dos dados). */
describe('excluir a conta do app pela web', () => {
	const html = renderToStaticMarkup(createElement(PaginaDeExcluirConta))
	const texto = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

	it('a página é rota pública', () => {
		expect(ROTAS_PUBLICAS).toContain('/excluir-conta')
	})

	it('nomeia o app e quem o publica', () => {
		expect(texto).toContain('DW Aprova')
		expect(texto).toContain('DW Imóveis JP')
	})

	it('traz os dois caminhos: o botão do app e o WhatsApp, sem o app', () => {
		expect(texto).toContain('Perfil')
		expect(texto).toContain('Excluir minha conta e dados')
		expect(html).toContain(`href="${WHATSAPP}"`)
	})

	it('diz o que é apagado, o que pode ficar e em quanto tempo', () => {
		expect(texto).toContain('obrigação legal')
		expect(texto).toContain('15 dias')
	})
})

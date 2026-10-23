import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { AcessoAoApp, AcessoLiberado, estadoDoAcesso } from './AcessoAoApp'

const LINKS = { apk: 'https://x.test/app.apk', web: 'https://x.test/web' }

describe('AcessoAoApp', () => {
	it('estadoDoAcesso decide bloqueado, liberado e passos do iPhone', () => {
		expect(estadoDoAcesso(false, 'iPhone')).toEqual({ liberado: false, iphone: false })
		expect(estadoDoAcesso(true, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17)')).toEqual({
			liberado: true,
			iphone: true,
		})
		expect(estadoDoAcesso(true, 'Mozilla/5.0 (Linux; Android 14)')).toEqual({ liberado: true, iphone: false })
	})

	it('servidor renderiza o bloqueado: seção nomeada, formulário, nenhum link do app', () => {
		const html = renderToStaticMarkup(<AcessoAoApp />)
		expect(html).toContain('id="acesso-ao-app"')
		expect(html).toContain('aria-labelledby="acesso-titulo"')
		expect(html).toContain('Libere seu acesso ao app')
		expect(html).toContain('<form')
		expect(html).not.toContain('.apk')
		expect(html).not.toContain('Usar versão web')
	})

	it('liberado em Android: baixa o APK e usa a web, sem passos', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={LINKS} iphone={false} />)
		expect(html).toContain(`href="${LINKS.apk}"`)
		expect(html).toContain('Baixar para Android')
		expect(html).toContain(`href="${LINKS.web}"`)
		expect(html).toContain('Usar versão web')
		expect(html).not.toContain('<ol')
	})

	it('liberado sem APK não mostra o botão de Android', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={{ web: LINKS.web }} iphone={false} />)
		expect(html).not.toContain('Baixar para Android')
		expect(html).toContain('Usar versão web')
	})

	it('liberado no iPhone mostra três passos', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={LINKS} iphone />)
		expect(html.match(/<li>/g)?.length).toBe(3)
		expect(html).toContain('Adicionar à tela de início')
	})
})

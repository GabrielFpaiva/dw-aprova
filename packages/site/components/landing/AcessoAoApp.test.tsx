import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { AcessoAoApp, AcessoLiberado, estadoDoAcesso } from './AcessoAoApp'

const LINKS = { apk: 'https://x.test/app.apk', ios: 'https://x.test/ios', web: 'https://x.test/web' }

describe('AcessoAoApp', () => {
	it('estadoDoAcesso decide bloqueado, liberado e passos do iPhone', () => {
		expect(estadoDoAcesso(false, 'iPhone')).toEqual({ liberado: false, iphone: false })
		expect(estadoDoAcesso(true, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17)')).toEqual({
			liberado: true,
			iphone: true,
		})
		expect(estadoDoAcesso(true, 'Mozilla/5.0 (Linux; Android 14)')).toEqual({ liberado: true, iphone: false })
		const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
		expect(estadoDoAcesso(true, mac, true, 5).iphone).toBe(true)
	})

	it('estadoDoAcesso com a captura desligada já nasce liberado, sem depender do localStorage', () => {
		expect(estadoDoAcesso(false, 'Android', false)).toEqual({ liberado: true, iphone: false })
		expect(estadoDoAcesso(false, 'iPhone', false)).toEqual({ liberado: true, iphone: true })
	})

	it('servidor renderiza o bloqueado: seção nomeada, formulário, nenhum link do app', () => {
		const html = renderToStaticMarkup(<AcessoAoApp captura />)
		expect(html).toContain('id="acesso-ao-app"')
		expect(html).toContain('aria-labelledby="acesso-titulo"')
		expect(html).toContain('Libere seu acesso ao app')
		expect(html).toContain('<form')
		expect(html).not.toContain('.apk')
		expect(html).not.toContain('Usar versão web')
	})

	it('com a captura desligada o servidor mostra os links, sem formulário e sem coletar dado', () => {
		const html = renderToStaticMarkup(<AcessoAoApp captura={false} />)
		expect(html).toContain('Baixe o app')
		expect(html).not.toContain('<form')
		expect(html).not.toContain('Libere seu acesso ao app')
		expect(html).toContain('Usar versão web')
		expect(html).toContain('aria-live="polite"')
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
		const html = renderToStaticMarkup(
			<AcessoLiberado links={{ ios: LINKS.ios, web: LINKS.web }} iphone={false} />,
		)
		expect(html).not.toContain('Baixar para Android')
		expect(html).toContain('Usar versão web')
	})

	it('liberado no iPhone: a App Store vem primeiro e não há passos de instalar o site', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={LINKS} iphone />)
		expect(html).toContain(`href="${LINKS.ios}"`)
		expect(html).toContain('Baixar na App Store')
		expect(html.indexOf('Baixar na App Store')).toBeLessThan(html.indexOf('Baixar para Android'))
		expect(html).not.toContain('<ol')
	})

	it('liberado fora do iPhone também oferece a App Store, depois do Android', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={LINKS} iphone={false} />)
		expect(html).toContain('Baixar na App Store')
		expect(html.indexOf('Baixar para Android')).toBeLessThan(html.indexOf('Baixar na App Store'))
	})
})

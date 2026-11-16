import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Seguranca } from './Seguranca'

const VAZIA = { atual: '', nova: '', confirmacao: '' }

/** Task 124: a troca de senha do Meu perfil, com a atual conferida (ver `lib/auth/trocaDeSenha.ts`). */
describe('hub · Meu perfil, a segurança', () => {
	it('pede a atual, a nova e a confirmação, com o autocomplete de cada uma', () => {
		const html = renderToStaticMarkup(<Seguranca {...VAZIA} />)

		expect(html).toMatch(/autocomplete="current-password"/i)
		expect(html.match(/autocomplete="new-password"/gi)).toHaveLength(2)
		expect(html.split('type="password"')).toHaveLength(4)
	})

	/** Review da #124 (a regra da #322): sem o usuário, o gerenciador de senhas salvaria a nova sem a conta. */
	it('é um formulário com o e-mail de quem troca como usuário, escondido', () => {
		const html = renderToStaticMarkup(<Seguranca {...VAZIA} email="ana@dwimoveisjp.com.br" />)

		expect(html).toMatch(/^<section[^>]*>.*<form/)
		const usuario = html.match(/<input type="email"[^>]*>/)?.[0] ?? ''
		expect(usuario).toContain('autoComplete="username"')
		expect(usuario).toContain('hidden=""')
		expect(usuario).toContain('value="ana@dwimoveisjp.com.br"')
		// antes dos campos de senha, dentro do mesmo formulário
		expect(html.indexOf(usuario)).toBeGreaterThan(html.indexOf('<form'))
		expect(html.indexOf(usuario)).toBeLessThan(html.indexOf('type="password"'))
	})

	it('com um campo vazio, não deixa trocar', () => {
		const html = renderToStaticMarkup(<Seguranca atual="atual" nova="nova-senha-12" confirmacao="" />)

		expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Trocar senha/)
	})

	it('tudo preenchido, deixa trocar', () => {
		const html = renderToStaticMarkup(
			<Seguranca atual="atual" nova="nova-senha-12" confirmacao="nova-senha-12" />,
		)

		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Trocar senha/)
	})

	it('a recusa vai em alerta, e a troca feita, em aviso', () => {
		expect(renderToStaticMarkup(<Seguranca {...VAZIA} erro="A senha atual não confere." />)).toMatch(
			/role="alert"[^>]*>A senha atual não confere\./,
		)
		expect(renderToStaticMarkup(<Seguranca {...VAZIA} trocada />)).toMatch(
			/role="status"[^>]*>Senha trocada\./,
		)
	})
})

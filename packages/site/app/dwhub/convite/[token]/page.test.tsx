import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

let consulta = ''
mockarNavegacao({
	router: { push: () => {} },
	searchParams: () => new URLSearchParams(consulta),
})
const { default: ConvitePage } = await import('./page')

/** `use(params)` lê na hora uma promessa já resolvida: o React a reconhece pelo `status`. */
function parametros(token: string): Promise<{ token: string }> {
	const promessa = Promise.resolve({ token }) as Promise<{ token: string }> & {
		status: 'fulfilled'
		value: { token: string }
	}
	promessa.status = 'fulfilled'
	promessa.value = { token }
	return promessa
}

function renderizar(query: string): string {
	consulta = query
	return renderToStaticMarkup(<ConvitePage params={parametros('tok')} />)
}

/** Task 106.8: o e-mail do convite é do convite; a pessoa não o digita de novo. */
describe('convite · passo 1 sem campos de e-mail', () => {
	it('com ?email= mostra o e-mail como texto, sem campo para digitar', () => {
		const html = renderizar('email=ana@example.com&papel=CORRETOR')

		// texto na tela, não o `placeholder` de um campo
		expect(html).toContain('>ana@example.com<')
		expect(html).not.toContain('confirmar-email')
		expect(html).not.toContain('Confirmar e-mail')
		// o único `type="email"` é o campo de usuário escondido (próximo teste), não um campo a digitar
		expect(html.match(/type="email"/g)).toHaveLength(1)
	})

	/** P2-A4: sem campo de usuário, o gerenciador de senhas salva a senha sem usuário (ou com o WhatsApp/CPF). */
	it('com ?email= o formulário leva o e-mail como usuário da senha nova: escondido, só leitura e fora do Tab', () => {
		const html = renderizar('email=ana@example.com&papel=CORRETOR')

		const campo = html.match(/<input[^>]*type="email"[^>]*>/)?.[0] ?? ''
		expect(campo).toContain('autoComplete="username"')
		expect(campo).toContain('value="ana@example.com"')
		expect(campo).toContain('readOnly=""')
		// `hidden` tira o campo do Tab e do leitor de tela
		expect(campo).toContain('hidden=""')
		// dentro do formulário da senha, antes dos campos de senha
		const form = html.slice(html.indexOf('<form'))
		expect(form.indexOf('type="email"')).toBeGreaterThan(-1)
		expect(form.indexOf('type="email"')).toBeLessThan(form.indexOf('id="nova-senha"'))
	})

	it('sem ?email= não há campo de usuário', () => {
		expect(renderizar('')).not.toContain('type="email"')
	})

	it('sem ?email= não há e-mail na tela, e os campos de senha seguem', () => {
		const html = renderizar('')

		expect(html).not.toContain('confirmar-email')
		expect(html).toContain('id="nova-senha"')
		expect(html).toContain('id="confirmar-senha"')
	})
})

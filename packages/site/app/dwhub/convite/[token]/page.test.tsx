import { describe, expect, it, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

let consulta = ''
mock.module('next/navigation', () => ({
	useSearchParams: () => new URLSearchParams(consulta),
	useRouter: () => ({ push: () => {} }),
}))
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
		expect(html).not.toContain('type="email"')
	})

	it('sem ?email= não há e-mail na tela, e os campos de senha seguem', () => {
		const html = renderizar('')

		expect(html).not.toContain('confirmar-email')
		expect(html).toContain('id="nova-senha"')
		expect(html).toContain('id="confirmar-senha"')
	})
})

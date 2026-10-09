import { describe, expect, it, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/perfil', useRouter: () => ({}) }))
const { MeuPerfil } = await import('./MeuPerfil')

const BASE = {
	iniciais: 'AS',
	nome: 'Ana Souza',
	email: 'ana@dwimoveisjp.com.br',
	papel: 'Correspondente',
	whatsapp: '',
}

/** Task 92 (reunião de 08/10): quem já tinha conta informa o WhatsApp no perfil, sem obrigar. */
describe('hub · Meu perfil', () => {
	it('mostra nome, e-mail e papel, e o campo do WhatsApp', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} />)

		expect(html).toContain('Ana Souza')
		expect(html).toContain('ana@dwimoveisjp.com.br')
		expect(html).toContain('Correspondente')
		expect(html).toContain('WhatsApp')
	})

	it('vazio ou pela metade, não deixa salvar', () => {
		for (const whatsapp of ['', '(83) 9 99']) {
			const html = renderToStaticMarkup(<MeuPerfil {...BASE} whatsapp={whatsapp} />)
			expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Salvar WhatsApp/)
		}
	})

	it('com DDD, deixa salvar', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} whatsapp="(83) 9 9912-4477" />)

		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Salvar WhatsApp/)
	})

	it('o número salvo vira o link do WhatsApp, para conferir', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} whatsapp="(83) 9 9912-4477" salvo="83999124477" />)

		expect(html).toContain('href="https://wa.me/5583999124477"')
	})

	it('mostra a recusa da API', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} erro="Não foi possível salvar." />)

		expect(html).toContain('role="alert"')
		expect(html).toContain('Não foi possível salvar.')
	})
})

import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { FolhaDoEnvio } from './FolhaDoEnvio'
import { Padrao } from './FolhaDoEnvio.stories'

const base = Padrao.args as Parameters<typeof FolhaDoEnvio>[0]
const botao = (html: string, rotulo: string) =>
	html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${rotulo}</button>`))?.[0] ?? ''

describe('hub · B02 no celular · a folha do lead novo (task 130.7)', () => {
	it('mostra o tempo, o nome, o que procura, o anúncio e as duas respostas', () => {
		const html = renderToStaticMarkup(<FolhaDoEnvio {...base} />)
		for (const texto of [
			'Lead novo para você',
			'3:12',
			'Juliana Prado',
			'2 quartos em Mangabeira',
			'Use seu FGTS na entrada',
		])
			expect(html).toContain(texto)
		expect(botao(html, 'Aceitar')).not.toBe('')
		expect(botao(html, 'Recusar')).not.toBe('')
	})

	it('sem o que procura ou o anúncio, a linha não aparece vazia', () => {
		const html = renderToStaticMarkup(<FolhaDoEnvio {...base} procura={null} anuncio={undefined} />)
		expect(html).not.toContain('Procura')
		expect(html).not.toContain('Anúncio')
	})

	it('aceitando, o Aceitar gira e o Recusar e o ✕ não respondem', () => {
		const html = renderToStaticMarkup(<FolhaDoEnvio {...base} respondendo="aceite" />)
		expect(botao(html, 'Aceitar')).toContain('aria-busy="true"')
		expect(botao(html, 'Recusar')).toContain('aria-disabled="true"')
		expect(botao(html, 'Recusar')).not.toContain('aria-busy')
		expect(html).toMatch(/aria-label="Fechar sem responder" aria-disabled="true"/)
	})

	it('o erro da resposta fica dentro da folha', () => {
		expect(renderToStaticMarkup(<FolhaDoEnvio {...base} erro="Tente de novo." />)).toContain(
			'role="alert">Tente de novo.',
		)
	})
})

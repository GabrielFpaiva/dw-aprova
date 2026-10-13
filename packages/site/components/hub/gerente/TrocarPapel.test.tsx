import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { TrocarPapel } from './TrocarPapel'

const desligado = /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Trocar papel/

describe('hub · D03.6 trocar papel', () => {
	const base = { nome: 'Sérgio Prado', subtitulo: 'Gerente · sergio@dw.com', papelAtual: 'GERENTE' }

	it('oferece os quatro papéis, com o de hoje marcado e o botão desligado até escolher outro', () => {
		const html = renderToStaticMarkup(<TrocarPapel {...base} papel="GERENTE" />)

		expect(html).toContain('Trocar o papel de Sérgio Prado')
		for (const papel of ['Corretor', 'Correspondente', 'Gerente', 'Financeiro'])
			expect(html).toContain(`>${papel}<`)
		expect(html).toMatch(/<option value="GERENTE" selected="">Gerente</)
		expect(html).toMatch(desligado)
		expect(html).not.toContain('passa a usar o Hub')
	})

	it('com outro papel escolhido, diz o que muda e deixa trocar', () => {
		const html = renderToStaticMarkup(<TrocarPapel {...base} papel="FINANCEIRO" />)

		expect(html).toContain('Sérgio Prado passa a usar o Hub como Financeiro já no próximo clique.')
		expect(html).not.toMatch(desligado)
	})

	it('com carteira, diz o que fazer antes e não deixa trocar, nem escolher', () => {
		const html = renderToStaticMarkup(
			<TrocarPapel
				nome="Diego Barros"
				subtitulo="Corretor · diego@dw.com"
				papelAtual="CORRETOR"
				papel="CORRETOR"
				bloqueio="Diego Barros tem 27 clientes na carteira."
			/>,
		)

		expect(html).toContain('Diego Barros tem 27 clientes na carteira.')
		expect(html).toMatch(desligado)
		expect(html).toMatch(/<select[^>]*disabled/)
	})
})

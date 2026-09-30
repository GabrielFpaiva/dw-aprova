import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeAnotacao } from './DialogoDeAnotacao'
import { LinhaDoTempo } from './LinhaDoTempo'

describe('hub · linha do tempo com as etapas personalizadas (task 67)', () => {
	it('a anotação tem selo e marcador próprios; a etapa oficial segue como era', () => {
		const html = renderToStaticMarkup(
			<LinhaDoTempo
				passos={[
					{ titulo: 'Negociação iniciada', detalhe: '10/09', estado: 'feito' },
					{
						titulo: 'Cliente viaja até o dia 10',
						detalhe: '11/09 · Marcos Silva · corretor',
						estado: 'feito',
						anotacao: true,
						chave: 'a1',
					},
				]}
			/>,
		)

		const [oficial, anotacao] = html.split('<li').slice(1)
		expect(oficial).not.toContain('data-anotacao')
		expect(oficial).not.toContain('Anotação')
		expect(anotacao).toContain('data-anotacao="true"')
		expect(anotacao).toContain('<span class="dwhub-passo-selo">Anotação</span> Cliente viaja até o dia 10')
	})
})

describe('hub · diálogo "Adicionar etapa" (task 67)', () => {
	const dialogo = (texto: string, salvando = false) =>
		renderToStaticMarkup(<DialogoDeAnotacao subtitulo="Ana · T2 · 704" texto={texto} salvando={salvando} />)

	it('vazio, o primário espera o texto; o contador conta depois de aparar', () => {
		const html = dialogo('   ')
		expect(html).toContain('0 de 140 caracteres')
		expect(html).toMatch(/<button[^>]*disabled[^>]*title="Escreva a etapa para continuar"/)
	})

	it('o contador conta um emoji como um caractere, e com um só o primário continua desligado', () => {
		const html = dialogo('👍')
		expect(html).toContain('1 de 140 caracteres')
		expect(html).toMatch(/<button[^>]*disabled[^>]*title="Escreva a etapa para continuar"/)
	})

	it('acima do limite, o campo diz quanto passou; sem maxLength nativo', () => {
		const html = dialogo('a'.repeat(141))
		expect(html).toContain('Use até 140 caracteres (tem 141).')
		expect(html).not.toContain('maxLength')
		expect(html).not.toContain('maxlength')
	})

	it('salvando, a caixa fica só de leitura, e não desligada', () => {
		const html = dialogo('Cliente viaja', true)
		expect(html).toContain('readOnly=""')
		expect(html).not.toMatch(/<textarea[^>]*disabled/)
	})
})

import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ResultadoDoCredito } from '@/lib/hub/analiseDeCredito'
import { DialogoDeAnaliseDeCredito } from './DialogoDeAnaliseDeCredito'

describe('hub · diálogo "Registrar análise de crédito" (task 65)', () => {
	const dialogo = (resultado: ResultadoDoCredito | '', condicao = '', salvando = false) =>
		renderToStaticMarkup(
			<DialogoDeAnaliseDeCredito
				subtitulo="Ana · T2 · 704"
				resultado={resultado}
				condicao={condicao}
				salvando={salvando}
			/>,
		)

	it('sem resultado, o primário espera a escolha, e o texto diz o que cada um faz', () => {
		const html = dialogo('')
		expect(html).toMatch(/<button[^>]*disabled[^>]*title="Escolha o resultado da análise."/)
		expect(html).toContain('Recusado ou condicionado encerra o processo')
		expect(html).toContain('Aprovado · 30% do imóvel')
		expect(html).not.toContain('Condição')
	})

	it('aprovado liga o primário, sem o campo da condição', () => {
		const html = dialogo('APROVADO_25')
		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>.*Registrar análise/)
		expect(html).toContain('segue para a simulação')
		expect(html).not.toContain('Condição')
	})

	it('condicionado mostra a condição e espera por ela; o contador conta depois de aparar', () => {
		const vazio = dialogo('CONDICIONADO', '   ')
		expect(vazio).toContain('Condição')
		expect(vazio).toContain('0 de 500 caracteres')
		expect(vazio).toMatch(/<button[^>]*disabled[^>]*title="Escreva a condição do crédito."/)
		expect(dialogo('CONDICIONADO', 'Entrada de R$ 20 mil')).toContain('20 de 500 caracteres')
		expect(dialogo('CONDICIONADO', 'x'.repeat(501))).toContain('Use até 500 caracteres (tem 501).')
	})

	it('registrando, a condição fica só de leitura e o primário gira', () => {
		const html = dialogo('CONDICIONADO', 'Entrada de R$ 20 mil', true)
		expect(html).toContain('readOnly')
		expect(html).toContain('Registrando…')
	})
})

import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Consentimento } from './Consentimento'

const nada = () => {}

describe('03 · Consentimento', () => {
	/** O Gabriel, 21/10: o texto dos dados fala do atendimento da DW, sem citar a Didit nem "não vendemos". */
	it('"Seus dados" diz que só são usados no atendimento da DW', () => {
		const html = renderToStaticMarkup(
			<Consentimento aoAutorizar={nada} aoVoltar={nada} urlDosTermos="/termos" />,
		)
		expect(html).toContain('Ficam protegidos e só são usados no seu atendimento pela DW.')
		expect(html).not.toContain('vendemos')
	})

	/** Task 108: o clique em "Continuar" já vale como aceite, então não há caixa para marcar. */
	it('não tem caixa de marcar e o botão diz só "Continuar"', () => {
		const html = renderToStaticMarkup(
			<Consentimento aoAutorizar={nada} aoVoltar={nada} urlDosTermos="/termos" />,
		)
		expect(html).not.toContain('type="checkbox"')
		expect(html).toContain('>Continuar<')
		expect(html).not.toContain('Autorizar e continuar')
		expect(html).toContain('Autorizo o uso do meu CPF para me identificar e mostrar os imóveis da DW.')
	})
})

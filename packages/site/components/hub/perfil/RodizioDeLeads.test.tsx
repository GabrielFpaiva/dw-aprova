import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { RodizioDeLeads } from './RodizioDeLeads'

const base = {
	prazoDoAceiteMinutos: 5,
	abreAs: 8,
	fechaAs: 20,
	eu: null,
	gerente: { equipe: [] },
}

/** O detalhe do botão da gerente acompanha a chave: ligada, não pode dizer "Desligada". */
describe('RodizioDeLeads · botão da esteira', () => {
	it('desligada: diz que nenhum lead sai sozinho', () => {
		const html = renderToStaticMarkup(<RodizioDeLeads {...base} ligada={false} />)
		expect(html).toContain('Desligada, nenhum lead sai sozinho')
	})

	it('ligada: diz que o lead novo sai sozinho, e não "Desligada"', () => {
		const html = renderToStaticMarkup(<RodizioDeLeads {...base} ligada />)
		expect(html).toContain('Ligada, cada lead novo sai sozinho')
		expect(html).not.toContain('Desligada')
	})
})

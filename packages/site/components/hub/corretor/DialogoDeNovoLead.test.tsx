import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeNovoLead } from './DialogoDeNovoLead'

const valores = {
	nome: 'Marcos Vieira',
	cpf: '529.982.247-25',
	telefone: '(83) 9 9876-5432',
	email: '',
	origem: '',
	observacao: '',
	primeiroImovel: 'SIM',
}

/** Task 84 (reunião de 08/10): o "Novo lead" também cadastra o cliente, então pergunta o primeiro imóvel. */
describe('hub · B01 novo lead · primeiro imóvel', () => {
	it('pergunta se é o primeiro imóvel, com Sim e Não, e mostra a resposta', () => {
		const html = renderToStaticMarkup(<DialogoDeNovoLead valores={valores} erros={{}} />)
		expect(html).toContain('É o primeiro imóvel do cliente?')
		expect(html).toMatch(/<option value="SIM" selected="">Sim<\/option>/)
		expect(html).toMatch(/<option value="NAO">Não<\/option>/)
	})

	it('sem resposta, o erro vai embaixo do campo', () => {
		const html = renderToStaticMarkup(
			<DialogoDeNovoLead
				valores={{ ...valores, primeiroImovel: '' }}
				erros={{ primeiroImovel: 'Responda se é o primeiro imóvel.' }}
			/>,
		)
		expect(html).toContain('Responda se é o primeiro imóvel.')
		expect(html).toContain('aria-invalid="true"')
	})
})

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

/** Pedido de 04/11: o CPF é opcional, e sem ele o e-mail e o primeiro imóvel (que moram no cliente) somem. */
describe('hub · B01 novo lead · sem CPF', () => {
	it('o CPF diz que é opcional; em branco, o e-mail e o primeiro imóvel não aparecem', () => {
		const html = renderToStaticMarkup(<DialogoDeNovoLead valores={{ ...valores, cpf: '' }} erros={{}} />)
		expect(html).toContain('CPF (opcional)')
		expect(html).not.toContain('E-mail')
		expect(html).not.toContain('É o primeiro imóvel do cliente?')
	})

	it('com CPF, os dois voltam', () => {
		const html = renderToStaticMarkup(<DialogoDeNovoLead valores={valores} erros={{}} />)
		expect(html).toContain('E-mail (opcional)')
		expect(html).toContain('É o primeiro imóvel do cliente?')
	})
})

import { describe, expect, it } from 'bun:test'
import { chaveDoTitular, corpoDoTitular, rotuloDoTitular, titularNaA16 } from './titularDoPedido'

/** Task 75: o lead da página de captura, sem CPF, como titular de um pedido. */
describe('hub · titular do pedido (A15.1 e A16)', () => {
	const cliente = {
		clienteId: 'c1',
		leadId: null,
		nome: 'Ana Paula',
		cpf: '•••.982.•••-••',
		telefone: null,
		ehLead: true,
	}
	const captura = {
		clienteId: null,
		leadId: 'l1',
		nome: 'Maria',
		cpf: null,
		telefone: '83998765432',
		ehLead: true,
	}

	it('o cliente sai com o CPF; o lead da captura, com o WhatsApp e sem CPF', () => {
		expect(rotuloDoTitular(cliente)).toBe('Ana Paula (lead) · CPF •••.982.•••-••')
		expect(rotuloDoTitular(captura)).toBe(
			'Maria (lead da página de contato, sem CPF) · WhatsApp (83) 9 9876-5432',
		)
	})

	it('a API de antes (sem leadId nem telefone) segue como era', () => {
		expect(rotuloDoTitular({ clienteId: 'c1', nome: null, cpf: '•••', ehLead: false })).toBe(
			'Sem nome · CPF •••',
		)
		expect(corpoDoTitular({ clienteId: 'c1', nome: null, cpf: '•••', ehLead: false })).toEqual({
			clienteId: 'c1',
		})
	})

	it('a chave e o corpo seguem o titular', () => {
		expect(chaveDoTitular(cliente)).toBe('c1')
		expect(chaveDoTitular(captura)).toBe('lead:l1')
		expect(corpoDoTitular(cliente)).toEqual({ clienteId: 'c1' })
		expect(corpoDoTitular(captura)).toEqual({ leadId: 'l1' })
	})

	it('a linha "Titular" da A16', () => {
		expect(titularNaA16({ ...cliente, ehLead: false })).toBe('Cliente · CPF •••.982.•••-••')
		expect(titularNaA16(captura)).toBe('Lead da página de contato · sem CPF · WhatsApp (83) 9 9876-5432')
	})
})

import { describe, expect, it } from 'bun:test'
import { dadosDoCabecalhoDoCliente } from './cabecalhoDoCliente'

const base = {
	cpf: '•••.482.•••-••',
	telefone: '(83) 9••••-4821',
	desdeEm: new Date('2026-08-12T15:00:00Z'),
}

describe('cabeçalho da A04/B16/D05', () => {
	it('CPF, telefone e cliente desde, como no pen, para quem não declarou estado civil', () => {
		expect(dadosDoCabecalhoDoCliente({ ...base, estadoCivil: null })).toBe(
			'CPF •••.482.•••-••  ·  (83) 9••••-4821  ·  cliente desde 12/08/2026',
		)
	})

	/** Task 57: o estado civil declarado no cadastro vai junto dos dados do cliente. */
	it('com o estado civil declarado, ele entra depois do telefone', () => {
		expect(dadosDoCabecalhoDoCliente({ ...base, estadoCivil: 'CASADO' })).toBe(
			'CPF •••.482.•••-••  ·  (83) 9••••-4821  ·  Casado(a)  ·  cliente desde 12/08/2026',
		)
	})

	it('sem telefone, a linha não fica com separador sobrando', () => {
		expect(dadosDoCabecalhoDoCliente({ ...base, telefone: null, estadoCivil: 'VIUVO' })).toBe(
			'CPF •••.482.•••-••  ·  Viúvo(a)  ·  cliente desde 12/08/2026',
		)
	})

	/** Task 84: a resposta do primeiro imóvel vai depois do estado civil; some para quem não respondeu. */
	it('com o primeiro imóvel respondido, ele entra depois do estado civil', () => {
		expect(dadosDoCabecalhoDoCliente({ ...base, estadoCivil: 'CASADO', primeiroImovel: true })).toBe(
			'CPF •••.482.•••-••  ·  (83) 9••••-4821  ·  Casado(a)  ·  Primeiro imóvel  ·  cliente desde 12/08/2026',
		)
		expect(dadosDoCabecalhoDoCliente({ ...base, estadoCivil: null, primeiroImovel: false })).toBe(
			'CPF •••.482.•••-••  ·  (83) 9••••-4821  ·  Não é o primeiro imóvel  ·  cliente desde 12/08/2026',
		)
		expect(dadosDoCabecalhoDoCliente({ ...base, estadoCivil: null, primeiroImovel: null })).toBe(
			'CPF •••.482.•••-••  ·  (83) 9••••-4821  ·  cliente desde 12/08/2026',
		)
	})
})

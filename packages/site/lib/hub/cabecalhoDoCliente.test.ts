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
})

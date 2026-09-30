import { describe, expect, it } from 'bun:test'
import { escopoDeNegociacoes } from '@negociacao/objects'
import { Papel } from '@shared/auth'

const usuario = (papel: Papel) => ({ id: 'u1', email: 'quem@dw.com', papel })

describe('escopoDeNegociacoes', () => {
	it('o Gerente vê todas as negociações', () => {
		expect(escopoDeNegociacoes(usuario(Papel.GERENTE))).toEqual({ tipo: 'TODAS' })
	})

	it('o corretor vê as suas', () => {
		expect(escopoDeNegociacoes(usuario(Papel.CORRETOR))).toEqual({
			tipo: 'DO_CORRETOR',
			corretorId: 'u1',
		})
	})

	it('o correspondente vê as atribuídas a ele', () => {
		expect(escopoDeNegociacoes(usuario(Papel.CORRESPONDENTE))).toEqual({
			tipo: 'DO_CORRESPONDENTE',
			correspondenteId: 'u1',
		})
	})

	it('o cliente não vê nenhuma', () => {
		expect(escopoDeNegociacoes(usuario(Papel.CLIENTE))).toEqual({ tipo: 'NENHUMA' })
	})

	it('o financeiro não vê nenhuma pela lista de negociações (task 68)', () => {
		expect(escopoDeNegociacoes(usuario(Papel.FINANCEIRO))).toEqual({ tipo: 'NENHUMA' })
	})
})

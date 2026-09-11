import { describe, expect, it } from 'bun:test'
import { escopoDeNegociacoes } from '@negociacao/objects'
import { Papel } from '@shared/auth'

const usuario = (papel: Papel) => ({ id: 'u1', email: 'quem@dw.com', papel })

describe('escopoDeNegociacoes', () => {
	it('o administrador geral vê todas', () => {
		expect(escopoDeNegociacoes(usuario(Papel.ADMIN_GERAL))).toEqual({ tipo: 'TODAS' })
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

	it('o administrador de imóveis e o cliente não veem nenhuma', () => {
		expect(escopoDeNegociacoes(usuario(Papel.ADMIN_IMOVEIS))).toEqual({ tipo: 'NENHUMA' })
		expect(escopoDeNegociacoes(usuario(Papel.CLIENTE))).toEqual({ tipo: 'NENHUMA' })
	})
})

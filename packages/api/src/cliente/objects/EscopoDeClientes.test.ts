import { describe, expect, it } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { escopoDe } from './EscopoDeClientes'

const usuario = (papel: Papel): AuthenticatedUser => ({
	id: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f',
	email: 'pessoa@dwimoveisjp.com.br',
	papel,
})

describe('escopoDe', () => {
	it('o administrador geral alcança todos', () => {
		expect(escopoDe(usuario(Papel.ADMIN_GERAL))).toEqual({ tipo: 'TODOS' })
	})

	it('o corretor alcança a própria carteira', () => {
		expect(escopoDe(usuario(Papel.CORRETOR))).toEqual({
			tipo: 'CARTEIRA',
			corretorId: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f',
		})
	})

	it('o correspondente não alcança ninguém enquanto Negociacao não existe', () => {
		expect(escopoDe(usuario(Papel.CORRESPONDENTE))).toEqual({ tipo: 'NENHUM' })
	})

	it('o administrador de imóveis não alcança ninguém', () => {
		expect(escopoDe(usuario(Papel.ADMIN_IMOVEIS))).toEqual({ tipo: 'NENHUM' })
	})

	it('o cliente não alcança ninguém', () => {
		expect(escopoDe(usuario(Papel.CLIENTE))).toEqual({ tipo: 'NENHUM' })
	})
})

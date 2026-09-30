import { describe, expect, it } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { alcanca, escopoDe } from './EscopoDeClientes'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

const usuario = (papel: Papel): AuthenticatedUser => ({
	id: CORRETOR,
	email: 'pessoa@dwimoveisjp.com.br',
	papel,
})

describe('escopoDe', () => {
	it('o Gerente vê todos os clientes (decisão 11)', () => {
		expect(escopoDe(usuario(Papel.GERENTE))).toEqual({ tipo: 'TODOS' })
	})

	it('o corretor alcança a própria carteira', () => {
		expect(escopoDe(usuario(Papel.CORRETOR))).toEqual({
			tipo: 'CARTEIRA',
			corretorId: CORRETOR,
		})
	})

	it('o correspondente alcança os clientes atribuídos a ele', () => {
		expect(escopoDe(usuario(Papel.CORRESPONDENTE))).toEqual({
			tipo: 'ATRIBUIDOS',
			correspondenteId: CORRETOR,
		})
	})

	it('o cliente não alcança ninguém', () => {
		expect(escopoDe(usuario(Papel.CLIENTE))).toEqual({ tipo: 'NENHUM' })
	})

	it('o financeiro não alcança ninguém: opera só o módulo financeiro (task 68)', () => {
		expect(escopoDe(usuario(Papel.FINANCEIRO))).toEqual({ tipo: 'NENHUM' })
	})
})

describe('alcanca', () => {
	it('a carteira do corretor alcança o cliente dele, e não o alheio', () => {
		const escopo = { tipo: 'CARTEIRA', corretorId: CORRETOR } as const

		expect(alcanca(escopo, CORRETOR)).toBe(true)
		expect(alcanca(escopo, OUTRO)).toBe(false)
		expect(alcanca(escopo, null)).toBe(false)
	})

	/**
	 * A pergunta de `alcanca` é sobre carteira, e o correspondente não alcança por carteira:
	 * quem responde por ele é o repositório, consultando a negociação. Um `true` aqui abriria
	 * todo cliente a todo correspondente sem quebrar compilação nenhuma — por isso o caso tem
	 * teste próprio.
	 */
	it('o correspondente não alcança por carteira, nem a do cliente sem dono', () => {
		const escopo = { tipo: 'ATRIBUIDOS', correspondenteId: CORRETOR } as const

		expect(alcanca(escopo, CORRETOR)).toBe(false)
		expect(alcanca(escopo, null)).toBe(false)
	})

	it('TODOS alcança qualquer um, NENHUM não alcança ninguém', () => {
		expect(alcanca({ tipo: 'TODOS' }, null)).toBe(true)
		expect(alcanca({ tipo: 'NENHUM' }, CORRETOR)).toBe(false)
	})
})

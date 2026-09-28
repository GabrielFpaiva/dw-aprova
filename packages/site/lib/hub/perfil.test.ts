import { describe, expect, it } from 'bun:test'
import { esperaDaNovaTentativa } from './perfil'

describe('hub · perfil', () => {
	/** Uma falha passageira de `/equipe/me` não pode virar "sem perfil" até o F5 (review da PR #108). */
	it('tenta de novo duas vezes, cada vez esperando mais', () => {
		expect(esperaDaNovaTentativa(0)).toBe(600)
		expect(esperaDaNovaTentativa(1)).toBe(1200)
	})
	it('depois disso, desiste e deixa a tela decidir', () => {
		expect(esperaDaNovaTentativa(2)).toBeNull()
	})
})

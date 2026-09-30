import { describe, expect, it } from 'bun:test'
import { comPapelVigente, esperaDaNovaTentativa } from './perfil'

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

/**
 * Task 59: a Vercel e o Render sobem em momentos diferentes. Com o site novo e a API de antes da
 * 0048, `GET /equipe/me` ainda diz `DONO`: o site lê o Gerente nele, senão o Gerente cai no "sem
 * permissão" até a API subir.
 */
describe('perfil com o papel de hoje', () => {
	it('o DONO da API de antes vira GERENTE', () => {
		expect(comPapelVigente({ id: '1', nome: 'Ana', papel: 'DONO' })).toEqual({
			id: '1',
			nome: 'Ana',
			papel: 'GERENTE',
		})
	})

	it('os outros passam como vieram', () => {
		const corretor = { id: '2', nome: 'Rui', papel: 'CORRETOR' } as const
		expect(comPapelVigente(corretor)).toEqual(corretor)
	})
})

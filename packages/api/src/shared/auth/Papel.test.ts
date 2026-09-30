import { describe, expect, it } from 'bun:test'
import { isPapel, Papel, papelVigente } from './Papel'

describe('papel vigente', () => {
	it('o papel de hoje passa como está', () => {
		for (const papel of Object.values(Papel)) expect(papelVigente(papel)).toBe(papel)
	})

	/** Task 59: `DONO` (antes da 0048) e `ADMIN_GERAL` (antes da 0036) são o Gerente de hoje. */
	it('DONO e ADMIN_GERAL viram GERENTE', () => {
		expect(papelVigente('DONO')).toBe(Papel.GERENTE)
		expect(papelVigente('ADMIN_GERAL')).toBe(Papel.GERENTE)
	})

	it('o que não é papel continua não sendo', () => {
		for (const valor of ['ADMIN_IMOVEIS', 'toString', '', null, undefined, 1])
			expect(papelVigente(valor)).toBeNull()
	})

	it('DONO saiu do enum', () => {
		expect(isPapel('DONO')).toBe(false)
	})
})

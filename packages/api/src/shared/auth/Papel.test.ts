import { describe, expect, it } from 'bun:test'
import { isPapel, Papel, papelVigente } from './Papel'

describe('papel vigente', () => {
	it('o papel de hoje passa como está', () => {
		for (const papel of Object.values(Papel)) expect(papelVigente(papel)).toBe(papel)
	})

	/** Task 59: `DONO` (antes da 0048) é o Gerente de hoje. */
	it('DONO vira GERENTE', () => {
		expect(papelVigente('DONO')).toBe(Papel.GERENTE)
	})

	/** A tolerância ao `ADMIN_GERAL` (antes da 0036) saiu uma semana depois do deploy da fase 2. */
	it('ADMIN_GERAL não é mais papel', () => {
		expect(papelVigente('ADMIN_GERAL')).toBeNull()
	})

	it('o que não é papel continua não sendo', () => {
		for (const valor of ['ADMIN_IMOVEIS', 'toString', '', null, undefined, 1])
			expect(papelVigente(valor)).toBeNull()
	})

	it('DONO saiu do enum', () => {
		expect(isPapel('DONO')).toBe(false)
	})
})

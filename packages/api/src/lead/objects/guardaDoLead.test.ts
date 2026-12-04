import { describe, expect, it } from 'bun:test'
import { limiteSemContato, MESES_SEM_CONTATO } from './guardaDoLead'

describe('a guarda do lead sem cliente (D-35)', () => {
	it('12 meses de calendário, em UTC', () => {
		expect(MESES_SEM_CONTATO).toBe(12)
		expect(limiteSemContato(new Date('2027-12-10T11:00:00Z'))).toEqual(new Date('2026-12-10T11:00:00Z'))
	})

	it('o dia que não existe no mês de destino cai no último dia dele: nada sai antes do prazo', () => {
		expect(limiteSemContato(new Date('2028-02-29T11:00:00Z'))).toEqual(new Date('2027-02-28T11:00:00Z'))
	})
})

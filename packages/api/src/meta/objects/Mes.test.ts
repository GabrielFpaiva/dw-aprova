import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { Mes } from './Mes'

const erro = (fn: () => unknown): string => {
	try {
		fn()
	} catch (e) {
		return (e as BaseError<string>).code
	}
	throw new Error('esperava erro, e nada foi lançado')
}

describe('Mes', () => {
	it('lê o texto AAAA-MM e o devolve igual', () => {
		expect(Mes.de('2026-09').texto).toBe('2026-09')
		expect(Mes.de('2027-01').texto).toBe('2027-01')
	})

	it('recusa o que não é um mês', () => {
		for (const texto of ['2026-13', '2026-00', '2026-9', '26-09', '2026/09', '', '2026-09-01']) {
			expect(Mes.ehValido(texto)).toBe(false)
			expect(erro(() => Mes.de(texto))).toBe('MES_INVALIDO')
		}
	})

	/** O mês do negócio é o civil de Fortaleza (-03:00), como o `mesCivil` das leituras do Hub. */
	it('o mês de um instante é o de Fortaleza', () => {
		expect(Mes.doInstante(new Date('2026-10-01T02:59:59Z')).texto).toBe('2026-09')
		expect(Mes.doInstante(new Date('2026-10-01T03:00:00Z')).texto).toBe('2026-10')
		expect(Mes.doInstante(new Date('2026-12-31T23:00:00-03:00')).texto).toBe('2026-12')
	})

	it('o intervalo vai da meia-noite do dia 1º em Fortaleza à do mês seguinte', () => {
		const { inicio, fim } = Mes.de('2026-12').intervalo()
		expect(inicio.toISOString()).toBe('2026-12-01T03:00:00.000Z')
		expect(fim.toISOString()).toBe('2027-01-01T03:00:00.000Z')
	})

	it('o anterior e o seguinte atravessam o ano', () => {
		expect(Mes.de('2026-01').anterior().texto).toBe('2025-12')
		expect(Mes.de('2026-12').seguinte().texto).toBe('2027-01')
	})

	it('compara pela ordem do calendário', () => {
		expect(Mes.de('2026-08').antesDe(Mes.de('2026-09'))).toBe(true)
		expect(Mes.de('2025-12').antesDe(Mes.de('2026-01'))).toBe(true)
		expect(Mes.de('2026-09').antesDe(Mes.de('2026-09'))).toBe(false)
		expect(Mes.de('2026-10').antesDe(Mes.de('2026-09'))).toBe(false)
	})
})

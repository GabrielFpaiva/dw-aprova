import { describe, expect, it } from 'bun:test'
import { data, diaMes, dinheiro, iniciais, mesPorExtenso, tempoDesde } from './formatar'

const agora = new Date('2026-09-21T15:00:00-03:00')
const antes = (ms: number) => new Date(agora.getTime() - ms)
const MIN = 60 * 1000
const H = 60 * MIN
const D = 24 * H

describe('hub · formatar', () => {
	it('tempo desde: minutos, horas e dias, como o pen escreve', () => {
		expect(tempoDesde(antes(20 * MIN), agora)).toBe('há 20 min')
		expect(tempoDesde(antes(3 * H), agora)).toBe('há 3 h')
		expect(tempoDesde(antes(2 * D), agora)).toBe('há 2 d')
	})

	it('menos de um minuto é "agora", e data no futuro não vira "há -3 min"', () => {
		expect(tempoDesde(antes(10 * 1000), agora)).toBe('agora')
		expect(tempoDesde(new Date(agora.getTime() + H), agora)).toBe('agora')
	})

	it('o mês por extenso, com inicial maiúscula, em Fortaleza', () => {
		expect(mesPorExtenso(agora)).toBe('Setembro de 2026')
		expect(mesPorExtenso(new Date('2026-10-01T01:00:00Z'))).toBe('Setembro de 2026')
	})

	it('dinheiro sem centavos quando redondo, como no pen', () => {
		expect(dinheiro('342000.00')).toBe('R$ 342.000')
		expect(dinheiro('1847.50')).toBe('R$ 1.847,50')
	})

	it('iniciais: primeiro e último nome', () => {
		expect(iniciais('Gabriel Fernandes Paiva')).toBe('GP')
		expect(iniciais('Marina')).toBe('MA')
		expect(iniciais('')).toBe('?')
	})

	it('dia/mês e data completa no fuso de Fortaleza', () => {
		const madrugadaUtc = new Date('2026-08-13T02:00:00Z')
		expect(diaMes(madrugadaUtc)).toBe('12/08')
		expect(data(madrugadaUtc)).toBe('12/08/2026')
	})
})

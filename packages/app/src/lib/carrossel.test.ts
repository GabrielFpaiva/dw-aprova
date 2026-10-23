import { describe, expect, it } from 'bun:test'
import { type EstadoDoCarrossel, estadoInicial, proximoEstado, trocaSozinho } from './carrossel'

const TOTAL = 3
const em = (pagina: number, segurando: Partial<EstadoDoCarrossel['segurando']> = {}): EstadoDoCarrossel => ({
	pagina,
	segurando: { dedo: false, foco: false, ...segurando },
})

describe('carrossel da 01 · Abertura (task 113)', () => {
	it('nasce na página pedida, sem nada segurando', () => {
		expect(estadoInicial(2)).toEqual(em(2))
		expect(estadoInicial()).toEqual(em(0))
	})

	it('o tempo passa para a página seguinte, e da última volta à primeira', () => {
		expect(proximoEstado(em(0), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(1)
		expect(proximoEstado(em(1), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(2)
		expect(proximoEstado(em(2), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(0)
	})

	it('o tempo que vence com o dedo ou o foco segurando não troca a página', () => {
		expect(proximoEstado(em(0, { dedo: true }), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(0)
		expect(proximoEstado(em(0, { foco: true }), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(0)
	})

	it('o toque no pontinho vai à página dele, e uma página que não existe não muda nada', () => {
		expect(proximoEstado(em(0), { tipo: 'IR', pagina: 2 }, TOTAL).pagina).toBe(2)
		expect(proximoEstado(em(1), { tipo: 'IR', pagina: 3 }, TOTAL)).toEqual(em(1))
		expect(proximoEstado(em(1), { tipo: 'IR', pagina: -1 }, TOTAL)).toEqual(em(1))
	})

	it('o dedo e o foco seguram cada um por si: soltar um com o outro ainda dentro não solta o carrossel', () => {
		const comOsDois = proximoEstado(em(0, { dedo: true }), { tipo: 'SEGURAR', por: 'foco' }, TOTAL)
		expect(comOsDois.segurando).toEqual({ dedo: true, foco: true })
		const soOFoco = proximoEstado(comOsDois, { tipo: 'SOLTAR', por: 'dedo' }, TOTAL)
		expect(soOFoco.segurando).toEqual({ dedo: false, foco: true })
		expect(trocaSozinho(soOFoco, { total: TOTAL, movimentoReduzido: false })).toBe(false)
		const solto = proximoEstado(soOFoco, { tipo: 'SOLTAR', por: 'foco' }, TOTAL)
		expect(trocaSozinho(solto, { total: TOTAL, movimentoReduzido: false })).toBe(true)
	})

	it('troca sozinho só sem movimento reduzido, com mais de uma página e sem nada segurando', () => {
		expect(trocaSozinho(em(0), { total: TOTAL, movimentoReduzido: false })).toBe(true)
		expect(trocaSozinho(em(0), { total: TOTAL, movimentoReduzido: true })).toBe(false)
		expect(trocaSozinho(em(0), { total: 1, movimentoReduzido: false })).toBe(false)
		expect(trocaSozinho(em(0, { dedo: true }), { total: TOTAL, movimentoReduzido: false })).toBe(false)
		expect(trocaSozinho(em(0, { foco: true }), { total: TOTAL, movimentoReduzido: false })).toBe(false)
	})
})

import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import type { BaseError } from '@shared/types/BaseError'
import { PreAnalise } from './PreAnalise'

const CLIENTE = randomUUID()
const X = randomUUID()
const Y = randomUUID()
const ONTEM = new Date('2026-10-21T12:00:00Z')
const HOJE = new Date('2026-10-22T12:00:00Z')

const codigo = (fn: () => void): string | undefined => {
	try {
		fn()
	} catch (erro) {
		return (erro as BaseError).code
	}
	return undefined
}

describe('PreAnalise', () => {
	it('abre aberta, com o correspondente, sem reabertura', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: ONTEM })

		expect(pa.aberta).toBe(true)
		expect(pa.correspondenteId).toBe(X)
		expect(pa.abertaEm).toEqual(ONTEM)
		expect(pa.encerradaEm).toBeNull()
		expect(pa.reaberturas).toBe(0)
	})

	it('abre órfã quando ninguém está disponível', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: null, agora: ONTEM })

		expect(pa.aberta).toBe(true)
		expect(pa.correspondenteId).toBeNull()
	})

	it('encerra guardando o correspondente, para a reabertura saber quem era', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: ONTEM })
		pa.encerrar(HOJE)

		expect(pa.aberta).toBe(false)
		expect(pa.encerradaEm).toEqual(HOJE)
		expect(pa.correspondenteId).toBe(X)
	})

	it('reabre contando a reabertura, com o correspondente dado e a espera contada de novo', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: ONTEM })
		pa.encerrar(ONTEM)
		pa.reabrir(Y, HOJE)

		expect(pa.aberta).toBe(true)
		expect(pa.encerradaEm).toBeNull()
		expect(pa.correspondenteId).toBe(Y)
		expect(pa.abertaEm).toEqual(HOJE)
		expect(pa.reaberturas).toBe(1)

		pa.encerrar(HOJE)
		pa.reabrir(null, HOJE)
		expect(pa.reaberturas).toBe(2)
		expect(pa.correspondenteId).toBeNull()
	})

	it('atribui e fica sem correspondente só aberta', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: null, agora: ONTEM })
		pa.atribuir(X)
		expect(pa.correspondenteId).toBe(X)
		pa.ficarSemCorrespondente()
		expect(pa.correspondenteId).toBeNull()

		pa.encerrar(HOJE)
		expect(codigo(() => pa.atribuir(Y))).toBe('TRANSICAO_INVALIDA')
		expect(codigo(() => pa.ficarSemCorrespondente())).toBe('TRANSICAO_INVALIDA')
	})

	/**
	 * Review do f2c59c10: uma reavaliação que fixou o relógio antes de outra reabrir a pré-análise encerrava com um
	 * horário anterior à reabertura, e a linha gravada (`encerrada_em < aberta_em`) não voltava mais do banco.
	 */
	it('encerrar com um horário anterior à abertura encerra na abertura, e a linha volta do banco', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: HOJE })
		pa.encerrar(ONTEM)

		expect(pa.encerradaEm).toEqual(HOJE)
		expect(codigo(() => PreAnalise.restore(pa.toProps()))).toBeUndefined()
	})

	it('não encerra encerrada nem reabre aberta', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: ONTEM })
		expect(codigo(() => pa.reabrir(X, HOJE))).toBe('TRANSICAO_INVALIDA')
		pa.encerrar(HOJE)
		expect(codigo(() => pa.encerrar(HOJE))).toBe('TRANSICAO_INVALIDA')
	})

	it('restore devolve o que toProps gravou', () => {
		const pa = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: ONTEM })
		pa.encerrar(HOJE)

		expect(PreAnalise.restore(pa.toProps()).toProps()).toEqual(pa.toProps())
	})

	it('restore recusa reaberturas negativas ou fracionárias e encerrada antes de aberta', () => {
		const base = PreAnalise.abrir({ clienteId: CLIENTE, correspondenteId: X, agora: HOJE }).toProps()

		expect(codigo(() => PreAnalise.restore({ ...base, reaberturas: -1 }))).toBe('PRE_ANALISE_CORROMPIDA')
		expect(codigo(() => PreAnalise.restore({ ...base, reaberturas: 1.5 }))).toBe('PRE_ANALISE_CORROMPIDA')
		expect(codigo(() => PreAnalise.restore({ ...base, encerradaEm: ONTEM }))).toBe('PRE_ANALISE_CORROMPIDA')
	})
})

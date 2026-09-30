import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Mes } from '@meta/objects'
import type { BaseError } from '@shared/types/BaseError'
import { MetaDeVenda, QUANTIDADE_DA_META } from './MetaDeVenda'

/** 30/09/2026, meio da tarde em Fortaleza: setembro é o mês corrente. */
const AGORA = new Date('2026-09-30T15:00:00-03:00')
const GERENTE = randomUUID()
const OUTRO_GERENTE = randomUUID()

const erro = (fn: () => unknown): string => {
	try {
		fn()
	} catch (e) {
		return (e as BaseError<string>).code
	}
	throw new Error('esperava erro, e nada foi lançado')
}

const definir = (quantidade: number, mes = '2026-09', agora = AGORA) =>
	MetaDeVenda.definir({ corretorId: randomUUID(), mes: Mes.de(mes), quantidade, por: GERENTE }, agora)

const guardada = (meta: MetaDeVenda) => ({
	id: meta.id.value,
	corretorId: meta.corretorId.value,
	mes: meta.mes.texto,
	quantidade: meta.quantidade,
	definidaPor: meta.definidaPor.value,
	definidaEm: meta.definidaEm,
})

describe('MetaDeVenda', () => {
	it('nasce com o corretor, o mês, a quantidade, quem definiu e quando', () => {
		const meta = definir(4)

		expect(meta.mes.texto).toBe('2026-09')
		expect(meta.quantidade).toBe(4)
		expect(meta.definidaPor.value).toBe(GERENTE)
		expect(meta.definidaEm).toEqual(AGORA)
	})

	it(`a quantidade é um inteiro de ${QUANTIDADE_DA_META.minimo} a ${QUANTIDADE_DA_META.maximo}`, () => {
		expect(definir(QUANTIDADE_DA_META.minimo).quantidade).toBe(1)
		expect(definir(QUANTIDADE_DA_META.maximo).quantidade).toBe(999)
		for (const quantidade of [0, -1, 1000, 2.5, Number.NaN]) {
			expect(erro(() => definir(quantidade))).toBe('META_INVALIDA')
		}
	})

	/** O mês que acabou é história: mudar a meta dele reescreveria a avaliação de quem já fechou o mês. */
	it('o mês corrente e os seguintes aceitam meta; o que já acabou, não', () => {
		expect(definir(3, '2026-09').mes.texto).toBe('2026-09')
		expect(definir(3, '2027-01').mes.texto).toBe('2027-01')
		expect(erro(() => definir(3, '2026-08'))).toBe('META_DE_MES_ENCERRADO')
	})

	it('o mês corrente é o de Fortaleza: às 23h do dia 30, ainda é setembro', () => {
		const tardeDaNoite = new Date('2026-09-30T23:30:00-03:00') // já 1º de outubro em UTC
		expect(definir(3, '2026-09', tardeDaNoite).mes.texto).toBe('2026-09')
	})

	it('alterar muda a quantidade, quem definiu e quando, e devolve o antes e o depois', () => {
		const meta = definir(4)
		const depois = new Date('2026-09-30T16:00:00-03:00')

		const mudanca = meta.alterar(6, OUTRO_GERENTE, depois)

		expect(mudanca).toEqual({ de: 4, para: 6 })
		expect(meta.quantidade).toBe(6)
		expect(meta.definidaPor.value).toBe(OUTRO_GERENTE)
		expect(meta.definidaEm).toEqual(depois)
	})

	it('alterar confere a mesma regra: quantidade e mês aberto; a mesma quantidade não é mudança', () => {
		const meta = definir(4)
		expect(erro(() => meta.alterar(4, OUTRO_GERENTE, AGORA))).toBe('META_SEM_MUDANCA')
		expect(meta.definidaPor.value).toBe(GERENTE)
		expect(erro(() => meta.alterar(0, GERENTE, AGORA))).toBe('META_INVALIDA')
		expect(erro(() => meta.alterar(5, GERENTE, new Date('2026-10-01T09:00:00-03:00')))).toBe(
			'META_DE_MES_ENCERRADO',
		)
		expect(meta.quantidade).toBe(4)
	})

	it('só se tira a meta de mês aberto', () => {
		const meta = definir(4)
		expect(() => meta.conferirRemocao(AGORA)).not.toThrow()
		expect(erro(() => meta.conferirRemocao(new Date('2026-10-01T09:00:00-03:00')))).toBe(
			'META_DE_MES_ENCERRADO',
		)
	})

	describe('restore', () => {
		it('volta do banco igual, mesmo de mês que já acabou', () => {
			const meta = definir(4)
			const lida = MetaDeVenda.restore(guardada(meta))
			expect(guardada(lida)).toEqual(guardada(meta))
		})

		it('recusa a linha fora da regra', () => {
			const linha = guardada(definir(4))
			expect(erro(() => MetaDeVenda.restore({ ...linha, quantidade: 0 }))).toBe('META_CORROMPIDA')
			expect(erro(() => MetaDeVenda.restore({ ...linha, mes: '2026-13' }))).toBe('META_CORROMPIDA')
		})
	})
})

import { describe, expect, it } from 'bun:test'
import { partesDaResposta } from './partesDaResposta'

describe('partesDaResposta', () => {
	it('cada parágrafo é uma mensagem', () => {
		expect(partesDaResposta('Oi!\n\nSou a Duda.')).toEqual(['Oi!', 'Sou a Duda.'])
	})

	it('no máximo três: o resto vai junto na última', () => {
		expect(partesDaResposta('a\n\nb\n\nc\n\nd')).toEqual(['a', 'b', 'c\n\nd'])
	})

	it('linha em branco com espaços também separa, e parágrafo vazio some', () => {
		expect(partesDaResposta('  a \n \n\n b ')).toEqual(['a', 'b'])
		expect(partesDaResposta('   ')).toEqual([])
	})

	it('tira o "(equipe)" que o modelo copiou do histórico', () => {
		expect(partesDaResposta('(equipe) Oi\n\n  (equipe)Tudo bem?')).toEqual(['Oi', 'Tudo bem?'])
	})
})

import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { Anotacao, TEXTO_DA_ANOTACAO } from './Anotacao'

const AGORA = new Date('2026-09-30T15:00:00.000Z')

const nova = (texto: string, autorPapel: Papel = Papel.CORRETOR) =>
	Anotacao.criar({ negociacaoId: randomUUID(), texto, autorId: randomUUID(), autorPapel }, AGORA)

const erro = (fn: () => unknown): string => {
	try {
		fn()
	} catch (e) {
		return (e as BaseError<string>).code
	}
	throw new Error('esperava erro, e nada foi lançado')
}

const guardada = () => {
	const anotacao = nova('Cliente pediu para esperar o 13º')
	return {
		id: anotacao.id.value,
		negociacaoId: anotacao.negociacaoId.value,
		texto: anotacao.texto,
		autorId: anotacao.autorId.value,
		autorPapel: anotacao.autorPapel,
		em: anotacao.em,
	}
}

describe('Anotacao', () => {
	it('nasce com o texto, o autor, o papel dele e a hora', () => {
		const anotacao = nova('Cliente pediu para esperar o 13º')

		expect(anotacao.texto).toBe('Cliente pediu para esperar o 13º')
		expect(anotacao.autorPapel).toBe(Papel.CORRETOR)
		expect(anotacao.em).toEqual(AGORA)
	})

	it('apara as pontas e junta os espaços e as quebras de linha: é uma linha da linha do tempo', () => {
		expect(nova('  Visita ao cartório\n\n marcada   para sexta  ').texto).toBe(
			'Visita ao cartório marcada para sexta',
		)
	})

	it(`aceita de ${TEXTO_DA_ANOTACAO.minimo} a ${TEXTO_DA_ANOTACAO.maximo} caracteres, contados depois de aparar`, () => {
		expect(nova('ok').texto).toBe('ok')
		expect(nova(`  ${'a'.repeat(TEXTO_DA_ANOTACAO.maximo)}  `).texto).toHaveLength(TEXTO_DA_ANOTACAO.maximo)
	})

	/**
	 * Review independente da #179: o zod e o `char_length` do Postgres contam pontos de código, e o
	 * `length` do JS conta unidades UTF-16 (um emoji vale 2). A entidade conta como os outros dois.
	 */
	it('conta pontos de código, como o zod e o CHECK: um emoji é um caractere', () => {
		expect(nova('👍'.repeat(TEXTO_DA_ANOTACAO.maximo)).texto).toBe('👍'.repeat(TEXTO_DA_ANOTACAO.maximo))
		expect(erro(() => nova('👍'))).toBe('ANOTACAO_INVALIDA')
		expect(erro(() => nova('👍'.repeat(TEXTO_DA_ANOTACAO.maximo + 1)))).toBe('ANOTACAO_INVALIDA')
	})

	it('recusa o texto curto demais, em branco ou longo demais', () => {
		expect(erro(() => nova('a'))).toBe('ANOTACAO_INVALIDA')
		expect(erro(() => nova('   \n  '))).toBe('ANOTACAO_INVALIDA')
		expect(erro(() => nova('a'.repeat(TEXTO_DA_ANOTACAO.maximo + 1)))).toBe('ANOTACAO_INVALIDA')
	})

	it('só corretor e correspondente anotam: o Gerente lê', () => {
		expect(nova('Pelo correspondente', Papel.CORRESPONDENTE).autorPapel).toBe(Papel.CORRESPONDENTE)
		expect(erro(() => nova('Pelo Gerente', Papel.GERENTE))).toBe('ANOTACAO_INVALIDA')
		expect(erro(() => nova('Pelo cliente', Papel.CLIENTE))).toBe('ANOTACAO_INVALIDA')
	})

	describe('restore', () => {
		it('volta igual ao que nasceu', () => {
			const props = guardada()

			const volta = Anotacao.restore(props)

			expect([volta.id.value, volta.texto, volta.autorPapel, volta.em]).toEqual([
				props.id,
				props.texto,
				props.autorPapel,
				props.em,
			])
		})

		it('recusa a linha que a regra não deixaria nascer', () => {
			expect(erro(() => Anotacao.restore({ ...guardada(), texto: 'a' }))).toBe('ANOTACAO_CORROMPIDA')
			expect(erro(() => Anotacao.restore({ ...guardada(), texto: ' com espaço ' }))).toBe(
				'ANOTACAO_CORROMPIDA',
			)
			expect(erro(() => Anotacao.restore({ ...guardada(), autorPapel: Papel.GERENTE }))).toBe(
				'ANOTACAO_CORROMPIDA',
			)
		})
	})
})

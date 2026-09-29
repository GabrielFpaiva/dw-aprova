import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	corpoDoEnvio,
	hojeDigitado,
	mascararData,
	mensagemDoErroDoProcesso,
	PROTOCOLO_MAXIMO,
} from './envioAoBanco'

/** 29/09/2026, 8h30 em Fortaleza: de manhã, o meio-dia de hoje ainda é futuro. */
const MANHA = new Date('2026-09-29T08:30:00-03:00')

describe('corpoDoEnvio', () => {
	it('envio de hoje vai com o instante do registro, não com o meio-dia (que de manhã é futuro)', () => {
		expect(corpoDoEnvio('  2026-0841 ', '29/09/2026', MANHA)).toEqual({
			corpo: { protocolo: '2026-0841', enviadoEm: MANHA.toISOString() },
		})
	})

	it('envio de outro dia vai como o meio-dia de Fortaleza daquele dia', () => {
		expect(corpoDoEnvio('2026-0841', '25/09/2026', MANHA)).toEqual({
			corpo: { protocolo: '2026-0841', enviadoEm: '2026-09-25T15:00:00.000Z' },
		})
	})

	it('à noite em Fortaleza (já amanhã em UTC), hoje ainda é hoje', () => {
		const noite = new Date('2026-09-29T23:30:00-03:00')
		expect(corpoDoEnvio('2026-0841', '29/09/2026', noite)).toEqual({
			corpo: { protocolo: '2026-0841', enviadoEm: noite.toISOString() },
		})
	})

	it('sem protocolo, recusa no campo do protocolo', () => {
		expect(corpoDoEnvio('   ', '29/09/2026', MANHA)).toEqual({
			erro: 'Escreva o protocolo que o banco deu ao envio.',
			campo: 'protocolo',
		})
	})

	it('protocolo acima do que a API aceita (200, depois do trim) recusa antes de chamar', () => {
		expect(PROTOCOLO_MAXIMO).toBe(200)
		expect(corpoDoEnvio(` ${'1'.repeat(200)} `, '29/09/2026', MANHA)).toHaveProperty('corpo')
		expect(corpoDoEnvio('1'.repeat(201), '29/09/2026', MANHA)).toEqual({
			erro: 'O protocolo tem no máximo 200 caracteres.',
			campo: 'protocolo',
		})
	})

	it('data que não existe ou fora do formato recusa no campo da data', () => {
		for (const texto of ['', '31/02/2026', '29/9/2026', 'ontem']) {
			expect(corpoDoEnvio('2026-0841', texto, MANHA)).toEqual({
				erro: 'Data inválida. Use dd/mm/aaaa.',
				campo: 'data',
			})
		}
	})

	it('data no futuro recusa: o envio já aconteceu', () => {
		expect(corpoDoEnvio('2026-0841', '30/09/2026', MANHA)).toEqual({
			erro: 'A data do envio não pode ser depois de hoje.',
			campo: 'data',
		})
	})
})

describe('hojeDigitado', () => {
	it('é o dia civil de Fortaleza, mesmo quando em UTC já é amanhã', () => {
		expect(hojeDigitado(new Date('2026-09-29T23:30:00-03:00'))).toBe('29/09/2026')
	})
})

describe('mascararData', () => {
	it('só dígitos, com as barras no lugar enquanto se digita', () => {
		expect(mascararData('2')).toBe('2')
		expect(mascararData('290')).toBe('29/0')
		expect(mascararData('29092026')).toBe('29/09/2026')
		expect(mascararData('29/09/2026')).toBe('29/09/2026')
		expect(mascararData('29-09-2026 extra 1')).toBe('29/09/2026')
		expect(mascararData('abc')).toBe('')
	})
})

describe('mensagemDoErroDoProcesso', () => {
	const GENERICA = 'Não foi possível registrar o envio. Tente de novo.'

	it('protocolo repetido diz o que conferir', () => {
		expect(mensagemDoErroDoProcesso(new ErroDaApi(409, 'PROTOCOLO_JA_USADO'), GENERICA)).toBe(
			'Esse protocolo já está registrado em outro processo. Confira o número que o banco deu.',
		)
	})

	it('processo que mudou de etapa, correção em aberto e negociação encerrada têm texto próprio', () => {
		const textos = [
			'TRANSICAO_DE_PROCESSO_INVALIDA',
			'CORRECAO_EM_ABERTO',
			'NEGOCIACAO_ENCERRADA',
			'PROCESSO_NAO_ENCONTRADO',
			'ENTRADA_INVALIDA',
		].map(codigo => mensagemDoErroDoProcesso(new ErroDaApi(409, codigo), GENERICA))
		for (const texto of textos) expect(texto).not.toBe(GENERICA)
		expect(new Set(textos).size).toBe(textos.length)
	})

	it('erro sem código conhecido, ou que nem veio da API, fica com a genérica de quem chamou', () => {
		expect(mensagemDoErroDoProcesso(new ErroDaApi(500, 'ERRO_INESPERADO'), GENERICA)).toBe(GENERICA)
		expect(mensagemDoErroDoProcesso(new TypeError('Failed to fetch'), GENERICA)).toBe(GENERICA)
	})

	it('nenhum texto fala em Caixa', () => {
		const codigos = [
			'PROTOCOLO_JA_USADO',
			'TRANSICAO_DE_PROCESSO_INVALIDA',
			'CORRECAO_EM_ABERTO',
			'NEGOCIACAO_ENCERRADA',
			'PROCESSO_NAO_ENCONTRADO',
			'ENTRADA_INVALIDA',
		]
		for (const codigo of codigos)
			expect(mensagemDoErroDoProcesso(new ErroDaApi(409, codigo), GENERICA)).not.toMatch(/caixa/i)
	})
})

import { describe, expect, it } from 'bun:test'
import { ALERTAS, TIPOS_DA_G04 } from './alertas'

describe('hub · G04', () => {
	/** Espelha `TIPOS_COM_PREFERENCIA` da API; um tipo novo lá sem rótulo aqui sumiria da tela. */
	it('todo tipo configurável tem rótulo', () => {
		for (const tipo of TIPOS_DA_G04) expect(ALERTAS[tipo]?.titulo).toBeTruthy()
	})
	it('os rótulos novos: a pendência (1B) e a solicitação só de liberação (1A)', () => {
		expect(ALERTAS.PENDENCIA_DO_CORRESPONDENTE.detalhe).toBe(
			'O correspondente ou o banco pediu correção e a tarefa é sua',
		)
		expect(ALERTAS.SOLICITACAO_ADMINISTRATIVA.detalhe).toBe('Pedido de acesso esperando decisão')
	})
})

describe('hub · G04 com a fase 1D', () => {
	/** A 1D criou o aviso ao correspondente quando a sinalização atribui o processo a ele. */
	it('tem o processo atribuído, depois dos da 1A', () => {
		expect(TIPOS_DA_G04.at(-2)).toBe('PROCESSO_ATRIBUIDO')
		expect(ALERTAS.PROCESSO_ATRIBUIDO).toEqual({
			titulo: 'Processo atribuído',
			detalhe: 'Um processo novo ficou com você',
		})
	})
})

describe('hub · G04 com a simulação por PDF', () => {
	/** O corretor é avisado de cada simulação registrada; desligável como os outros. */
	it('tem a simulação pronta, no fim, como o enum da API', () => {
		expect(TIPOS_DA_G04.at(-1)).toBe('SIMULACAO_PRONTA')
		expect(ALERTAS.SIMULACAO_PRONTA).toEqual({
			titulo: 'Simulação pronta',
			detalhe: 'O correspondente registrou a simulação de um cliente seu',
		})
	})
})

describe('hub · G04 com a análise de crédito (task 65)', () => {
	/** Review da #185: o tipo da consulta ao bureau passou a levar o resultado da análise de crédito. */
	it('a "Consulta de crédito" diz que leva o resultado da análise', () => {
		expect(ALERTAS.CONSULTA_DE_CREDITO.titulo).toBe('Consulta de crédito')
		expect(ALERTAS.CONSULTA_DE_CREDITO.detalhe).toContain('análise de crédito')
	})
})

describe('hub · G04 com o financeiro (task 69)', () => {
	/** Review da #190: a conformidade que abre o financeiro avisa também quem o registra, pelo mesmo tipo. */
	it('a "Conformidade" diz que avisa quem registra o financeiro', () => {
		expect(ALERTAS.RETORNO_DA_CAIXA.titulo).toBe('Conformidade')
		expect(ALERTAS.RETORNO_DA_CAIXA.detalhe).toContain('para quem registra o financeiro')
	})
})

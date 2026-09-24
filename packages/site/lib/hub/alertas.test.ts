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
		expect(ALERTAS.SOLICITACAO_ADMINISTRATIVA.detalhe).toBe('Liberação de acesso esperando decisão')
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

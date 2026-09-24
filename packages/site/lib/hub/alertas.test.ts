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

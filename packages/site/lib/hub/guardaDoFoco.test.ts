import { describe, expect, it } from 'bun:test'
import { focoCaiu } from './guardaDoFoco'

/**
 * O foco que a ação derrubou (revisão 1 dos filtros da G02, lista §6, #280 e #134): o controle com o foco saiu da
 * página ou desligou, e o navegador o largou no `body`.
 */
describe('hub · guarda do foco', () => {
	const body = { isConnected: true }

	it('o controle com o foco saiu da página, e o foco caiu no body', () => {
		const linha = { isConnected: false }
		expect(focoCaiu(linha, body, body)).toBe(true)
	})

	it('o controle com o foco desligou: no body, ou ainda nele', () => {
		const botao = { isConnected: true, disabled: true }
		expect(focoCaiu(botao, body, body)).toBe(true)
		expect(focoCaiu(botao, botao, body)).toBe(true)
	})

	it('o controle continua na página e ligado: o foco fica onde está', () => {
		const botao = { isConnected: true, disabled: false }
		expect(focoCaiu(botao, botao, body)).toBe(false)
	})

	it('o foco já foi para outro lugar: não o puxa de volta', () => {
		const linha = { isConnected: false }
		const outro = { isConnected: true }
		expect(focoCaiu(linha, outro, body)).toBe(false)
	})

	it('sem foco antes (no body), nada a devolver', () => {
		expect(focoCaiu(null, body, body)).toBe(false)
		expect(focoCaiu(body, body, body)).toBe(false)
	})
})

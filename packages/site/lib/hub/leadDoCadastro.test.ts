import { describe, expect, it } from 'bun:test'
import { ofereceAbrirLead } from './leadDoCadastro'

describe('ofereceAbrirLead', () => {
	it('oferece quando o cliente nasceu sem consulta (bureau desligado)', () => {
		expect(ofereceAbrirLead(null)).toBe(true)
	})

	it('não oferece ao liberado: a jornada dele não está bloqueada', () => {
		expect(ofereceAbrirLead('LIBERADO')).toBe(false)
	})

	it('não oferece quando o bureau não respondeu: a rotina ainda reconsulta', () => {
		expect(ofereceAbrirLead('FALHOU')).toBe(false)
	})

	it('não oferece ao bloqueado: o lead já nasceu com o cadastro', () => {
		expect(ofereceAbrirLead('BLOQUEADO')).toBe(false)
	})

	/** O `AbrirLead` é só do corretor: o Gerente cadastra, e o cliente segue com o corretor que o recebeu. */
	it('não oferece ao Gerente, nem com o bureau desligado', () => {
		expect(ofereceAbrirLead(null, true)).toBe(false)
	})
})

import { describe, expect, it } from 'bun:test'
import { formularioDepoisDoConflito } from './conflitoDasRegras'

const CAMPOS = ['prazo', 'limite'] as const

/**
 * Review da #188 (Codex): A muda só um prazo, B muda a comissão; o Salvar de A dá 409 e relê o que B
 * gravou. O campo que A não mexeu tem de seguir o gravado — senão parece mudado depois da releitura, e
 * o Salvar de novo devolve o valor velho por cima do de B.
 */
describe('hub · G05 o formulário depois do 409', () => {
	const base = {
		campos: CAMPOS,
		lidos: { prazo: '10', limite: '10' },
		atuais: { prazo: '10', limite: '25' },
	}

	it('o que a pessoa não mexeu segue o gravado; o que ela mexeu fica, marcado', () => {
		const depois = formularioDepoisDoConflito({
			...base,
			atuais: { prazo: '15', limite: '25' },
			digitados: { prazo: '12', limite: '10' },
			comissao: { mudou: false, digitada: '', atual: '5.50' },
		})
		expect(depois.valores).toEqual({ prazo: '12', limite: '25' })
		expect(depois.emConflito).toEqual({ prazo: 'Você tentou salvar 12; está salvo 15.' })
		expect(depois.comissao).toBe('5,5')
		expect(depois.conflitoDaComissao).toBeUndefined()
	})

	it('a comissão mexida fica como a pessoa digitou, com o conflito', () => {
		const depois = formularioDepoisDoConflito({
			...base,
			digitados: { prazo: '10', limite: '10' },
			comissao: { mudou: true, digitada: '2,5', atual: '5.50' },
		})
		expect(depois.valores).toEqual({ prazo: '10', limite: '25' })
		expect(depois.comissao).toBe('2,5')
		expect(depois.conflitoDaComissao).toBe('Você tentou salvar 2,5; está salvo 5,5%.')
	})

	it('comissão apagada pelo outro: o campo não mexido fica vazio', () => {
		const depois = formularioDepoisDoConflito({
			...base,
			digitados: { prazo: '11', limite: '10' },
			comissao: { mudou: false, digitada: '5,5', atual: null },
		})
		expect(depois.comissao).toBe('')
		expect(depois.conflitoDaComissao).toBeUndefined()
	})
})

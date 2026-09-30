import { describe, expect, it } from 'bun:test'
import { seloDaFila } from './VisaoGeralConectada'

describe('B01 · o selo de cada item da fila do dia', () => {
	it('o follow-up mensal (task 71) tem selo próprio', () => {
		expect(seloDaFila('FOLLOW_UP')).toEqual({ tom: 'warn', rotulo: 'Follow-up' })
		expect(seloDaFila('LEAD_SEM_CONTATO')).toEqual({ tom: 'danger', rotulo: 'Contato pendente' })
	})

	it('um tipo que o site ainda não conhece é neutro, sem derrubar a tela', () => {
		expect(seloDaFila('TIPO_NOVO_DA_API')).toEqual({ tom: 'neutro', rotulo: 'Pendência' })
	})
})

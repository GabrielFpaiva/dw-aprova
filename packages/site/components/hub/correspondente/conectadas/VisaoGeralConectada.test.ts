import { describe, expect, it } from 'bun:test'
import { esperamVoce } from './VisaoGeralConectada'

describe('C01 · o indicador "Esperam você"', () => {
	it('conta as análises de crédito da task 65 junto com simulações e envios', () =>
		expect(esperamVoce({ analisar: 2, simular: 1, enviar: 0 })).toEqual({
			valor: 3,
			detalhe: '2 análises de crédito, 1 simulação, 0 envios',
		}))

	it('sem análise, ou com a API de antes da task, o texto é o de sempre', () => {
		const deSempre = { valor: 3, detalhe: '2 simulações, 1 envio' }
		expect(esperamVoce({ analisar: 0, simular: 2, enviar: 1 })).toEqual(deSempre)
		expect(esperamVoce({ simular: 2, enviar: 1 })).toEqual(deSempre)
	})
})

import { describe, expect, it } from 'bun:test'
import { releSozinha } from '@/lib/hub/api'
import { esperamVoce, LEITURA_DAS_TRIAGENS } from './VisaoGeralConectada'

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

/** Review da #187: a falha da leitura das triagens (a API de antes do deploy) não some com o painel de vez. */
describe('C01 · a leitura das triagens', () => {
	it('é viva, e a falha vira lista vazia: a releitura sozinha segue tentando', () => {
		expect(releSozinha(LEITURA_DAS_TRIAGENS.caminho)).toBe(true)
		expect(LEITURA_DAS_TRIAGENS.opcoes.vazioNaFalha).toEqual({ leads: [] })
	})
})

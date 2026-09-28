import { describe, expect, it } from 'bun:test'
import { corpoDaRenda, rotuloDaRenda } from './rendaDeclarada'

describe('hub · renda declarada (B09)', () => {
	it('sem tipo não há o que enviar', () => {
		expect(corpoDaRenda('', '')).toEqual({ erro: 'Escolha o tipo de renda.' })
	})

	it('o valor é opcional: o tipo sozinho já decide a checklist', () => {
		expect(corpoDaRenda('INFORMAL', '  ')).toEqual({ corpo: { tipo: 'INFORMAL' } })
	})

	it('reais digitados viram centavos', () => {
		expect(corpoDaRenda('FORMAL', '2.500')).toEqual({
			corpo: { tipo: 'FORMAL', valorMensalCentavos: 250_000 },
		})
		expect(corpoDaRenda('FORMAL', '2.500,55')).toEqual({
			corpo: { tipo: 'FORMAL', valorMensalCentavos: 250_055 },
		})
		expect(corpoDaRenda('FORMAL_E_INFORMAL', '1.234,5')).toEqual({
			corpo: { tipo: 'FORMAL_E_INFORMAL', valorMensalCentavos: 123_450 },
		})
	})

	it('valor que não é dinheiro é recusado com o formato certo', () => {
		expect(corpoDaRenda('FORMAL', 'dois mil')).toEqual({
			erro: 'Use reais com até dois centavos: 2.500 ou 2.500,50.',
		})
		expect(corpoDaRenda('FORMAL', '0')).toHaveProperty('erro')
	})

	it('o rótulo diz o tipo e, se houver, o valor', () => {
		expect(rotuloDaRenda({ tipo: 'FORMAL', valorMensalCentavos: 250_000 })).toBe('Formal · R$ 2.500 por mês')
		expect(rotuloDaRenda({ tipo: 'INFORMAL', valorMensalCentavos: null })).toBe('Informal')
	})
})

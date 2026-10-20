import { describe, expect, it } from 'bun:test'
import {
	corpoDaRenda,
	mascararDinheiro,
	rotuloDaRenda,
	textoDaPrimeiraLeva,
	valorDaRendaNoCampo,
} from './rendaDeclarada'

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

	/**
	 * Achado do percurso de 29/09: a máscara preenchia pelos centavos, e quem digitou "3500" gravou
	 * R$ 35. Ela digita reais; a vírgula abre os centavos.
	 */
	it('a máscara digita reais: "3500" é R$ 3.500, e é isso que vai para a API', () => {
		expect(mascararDinheiro('5')).toBe('R$ 5')
		expect(mascararDinheiro('3500')).toBe('R$ 3.500')
		expect(corpoDaRenda('FORMAL', mascararDinheiro('3500'))).toEqual({
			corpo: { tipo: 'FORMAL', valorMensalCentavos: 350_000 },
		})
		expect(mascararDinheiro('1234567')).toBe('R$ 1.234.567')
	})

	it('a vírgula abre os centavos, com até dois dígitos', () => {
		expect(mascararDinheiro('2500,')).toBe('R$ 2.500,')
		expect(mascararDinheiro('2500,5')).toBe('R$ 2.500,5')
		expect(mascararDinheiro('R$ 2.500,501')).toBe('R$ 2.500,50')
		expect(mascararDinheiro('0,5')).toBe('R$ 0,5')
		expect(corpoDaRenda('FORMAL', mascararDinheiro('2500,5'))).toEqual({
			corpo: { tipo: 'FORMAL', valorMensalCentavos: 250_050 },
		})
	})

	it('a máscara reformata o que já estava mascarado: digitar e apagar mexem num dígito só', () => {
		expect(mascararDinheiro('R$ 3.5000')).toBe('R$ 35.000')
		expect(mascararDinheiro('R$ 3.50')).toBe('R$ 350')
		expect(mascararDinheiro('R$ 2.500,50')).toBe('R$ 2.500,50')
	})

	it('colado com ponto decimal ("2500.50"), o ponto vira a vírgula', () => {
		expect(mascararDinheiro('2500.50')).toBe('R$ 2.500,50')
		expect(mascararDinheiro('2.500')).toBe('R$ 2.500')
	})

	it('sem dígito, ou só zeros, o campo fica vazio (o valor é opcional)', () => {
		expect(mascararDinheiro('')).toBe('')
		expect(mascararDinheiro('abc')).toBe('')
		expect(mascararDinheiro('000')).toBe('')
	})

	it('a renda gravada volta ao campo já mascarada, e a máscara não a muda', () => {
		expect(valorDaRendaNoCampo(250_050)).toBe('R$ 2.500,50')
		expect(valorDaRendaNoCampo(350_000)).toBe('R$ 3.500')
		expect(mascararDinheiro(valorDaRendaNoCampo(250_050))).toBe('R$ 2.500,50')
	})

	it('o valor mascarado vira centavos no envio', () =>
		expect(corpoDaRenda('FORMAL', 'R$ 2.500,50')).toEqual({
			corpo: { tipo: 'FORMAL', valorMensalCentavos: 250_050 },
		}))
})

/** Anexo B, P2 do A4: o painel dizia "Formal pede dois contracheques" também para a renda informal. */
describe('hub · o que a renda muda na primeira leva', () => {
	/** Task 105: o extrato do informal é da primeira leva, junto com os contracheques de quem tem os dois. */
	it('formal pede os contracheques; informal, o extrato; as duas, os dois', () => {
		expect(textoDaPrimeiraLeva('FORMAL')).toBe('Formal pede dois contracheques na primeira leva.')
		expect(textoDaPrimeiraLeva('INFORMAL')).toBe('Informal pede o extrato bancário na primeira leva.')
		expect(textoDaPrimeiraLeva('FORMAL_E_INFORMAL')).toBe(
			'Formal e informal pede dois contracheques e o extrato bancário na primeira leva.',
		)
	})
})

/** Anexo B, P2 do A4: acima de R$ 21 milhões o valor estourava a coluna, e a API respondia 500. */
describe('hub · o valor da renda cabe no que a API guarda', () => {
	it('recusa na tela o valor que não cabe', () => {
		expect(corpoDaRenda('FORMAL', 'R$ 21.474.836,48')).toEqual({
			erro: 'Confira o valor: a renda mensal passa de R$ 21 milhões.',
		})
		expect(corpoDaRenda('FORMAL', 'R$ 21.474.836,47')).toEqual({
			corpo: { tipo: 'FORMAL', valorMensalCentavos: 2_147_483_647 },
		})
	})
})

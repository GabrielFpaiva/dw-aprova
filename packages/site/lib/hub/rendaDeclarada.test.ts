import { describe, expect, it } from 'bun:test'
import { corpoDaRenda, mascararDinheiro, rotuloDaRenda, textoDaPrimeiraLeva } from './rendaDeclarada'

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

	it('a máscara preenche pelos centavos, como app de banco', () => {
		expect(mascararDinheiro('5')).toBe('R$ 0,05')
		expect(mascararDinheiro('250050')).toBe('R$ 2.500,50')
		expect(mascararDinheiro('123456789')).toBe('R$ 1.234.567,89')
	})

	it('a máscara ignora o que não é dígito e reformata o que já estava mascarado', () => {
		// Apagar o último caractere de "R$ 2.500,50" deixa "R$ 2.500,5": sobra um dígito a menos.
		expect(mascararDinheiro('R$ 2.500,5')).toBe('R$ 250,05')
		expect(mascararDinheiro('R$ 2.500,501')).toBe('R$ 25.005,01')
	})

	it('sem dígito, ou só zeros, o campo fica vazio (o valor é opcional)', () => {
		expect(mascararDinheiro('')).toBe('')
		expect(mascararDinheiro('abc')).toBe('')
		expect(mascararDinheiro('000')).toBe('')
	})

	it('o valor mascarado vira centavos no envio', () =>
		expect(corpoDaRenda('FORMAL', 'R$ 2.500,50')).toEqual({
			corpo: { tipo: 'FORMAL', valorMensalCentavos: 250_050 },
		}))
})

/** Anexo B, P2 do A4: o painel dizia "Formal pede dois contracheques" também para a renda informal. */
describe('hub · o que a renda muda na primeira leva', () => {
	it('formal, e formal e informal, pedem dois contracheques; informal, nenhum', () => {
		expect(textoDaPrimeiraLeva('FORMAL')).toBe('Formal pede dois contracheques na primeira leva.')
		expect(textoDaPrimeiraLeva('FORMAL_E_INFORMAL')).toBe('Formal pede dois contracheques na primeira leva.')
		expect(textoDaPrimeiraLeva('INFORMAL')).toBe(
			'Informal não pede contracheque na primeira leva; o extrato bancário vem na segunda.',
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

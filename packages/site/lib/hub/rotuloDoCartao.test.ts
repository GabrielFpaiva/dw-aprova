import { describe, expect, it } from 'bun:test'
import { rotuloDoCartao } from './rotuloDoCartao'

/**
 * 125-D3-fix (C-23): a caixa alta é do cabeçalho da tabela. O rótulo que o cartão do celular desenha em cada célula
 * (`data-rotulo`) é o texto da coluna em frase: só a 1ª letra maiúscula, e as siglas como estão.
 */
describe('hub · o rótulo do cartão em frase', () => {
	it('rotuloDoCartao mantém a sigla CPF', () => {
		expect(rotuloDoCartao('CPF')).toBe('CPF')
		expect(rotuloDoCartao('CPF DO TITULAR')).toBe('CPF do titular')
		expect(rotuloDoCartao('TITULAR CPF')).toBe('Titular CPF')
	})

	it('a 1ª letra maiúscula e o resto minúsculo, com o acento', () => {
		expect(rotuloDoCartao('SITUAÇÃO')).toBe('Situação')
		expect(rotuloDoCartao('MOTIVO DO BLOQUEIO')).toBe('Motivo do bloqueio')
		expect(rotuloDoCartao('ÚLTIMA ATIVIDADE')).toBe('Última atividade')
		expect(rotuloDoCartao('AÇÕES')).toBe('Ações')
		expect(rotuloDoCartao('DELEGADO HÁ')).toBe('Delegado há')
	})

	it('palavra curta que não é sigla vira minúscula (TIPO, NOME, OBS)', () => {
		expect(rotuloDoCartao('TIPO')).toBe('Tipo')
		expect(rotuloDoCartao('NOME')).toBe('Nome')
		expect(rotuloDoCartao('OBS')).toBe('Obs')
		expect(rotuloDoCartao('METRAGEM E VALOR')).toBe('Metragem e valor')
	})

	it('as demais siglas da lista e o número ficam como estão', () => {
		expect(rotuloDoCartao('CRECI')).toBe('CRECI')
		expect(rotuloDoCartao('VGV')).toBe('VGV')
		expect(rotuloDoCartao('VENDAS / META')).toBe('Vendas / meta')
		expect(rotuloDoCartao('CARTEIRA / CARGA')).toBe('Carteira / carga')
		expect(rotuloDoCartao('T3 · 1102')).toBe('T3 · 1102')
	})

	it('o rótulo que já não é caixa alta passa como veio; o vazio também', () => {
		expect(rotuloDoCartao('Lead')).toBe('Lead')
		expect(rotuloDoCartao('WhatsApp')).toBe('WhatsApp')
		expect(rotuloDoCartao('')).toBe('')
	})
})

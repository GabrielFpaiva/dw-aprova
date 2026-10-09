import { describe, expect, it } from 'bun:test'
import {
	erroDoPrimeiroImovel,
	OPCOES_DO_PRIMEIRO_IMOVEL,
	primeiroImovelDoPedido,
	rotuloDoPrimeiroImovel,
} from './primeiroImovel'

/** Task 84 (reunião de 08/10): "É o primeiro imóvel?", obrigatório no cadastro do Hub. */
describe('primeiro imóvel', () => {
	it('as duas respostas, Sim e Não', () => {
		expect(OPCOES_DO_PRIMEIRO_IMOVEL.map(o => o.rotulo)).toEqual(['Sim', 'Não'])
	})

	it('em branco ou fora das opções é pendência', () => {
		expect(erroDoPrimeiroImovel('')).toEqual({
			mensagem: 'Responda se é o primeiro imóvel.',
			pendencia: 'Primeiro imóvel em branco',
		})
		expect(erroDoPrimeiroImovel('TALVEZ')).toBeDefined()
		expect(erroDoPrimeiroImovel('SIM')).toBeUndefined()
		expect(erroDoPrimeiroImovel('NAO')).toBeUndefined()
	})

	it('vira o booleano que a API pede', () => {
		expect(primeiroImovelDoPedido('SIM')).toBe(true)
		expect(primeiroImovelDoPedido('NAO')).toBe(false)
	})

	it('no cabeçalho: diz as duas respostas, e some para quem não respondeu', () => {
		expect(rotuloDoPrimeiroImovel(true)).toBe('Primeiro imóvel')
		expect(rotuloDoPrimeiroImovel(false)).toBe('Não é o primeiro imóvel')
		expect(rotuloDoPrimeiroImovel(null)).toBeNull()
		expect(rotuloDoPrimeiroImovel(undefined)).toBeNull()
	})
})

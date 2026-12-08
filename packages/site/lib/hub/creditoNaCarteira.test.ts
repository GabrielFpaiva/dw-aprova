import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CREDITOS_NA_CARTEIRA, creditoNaTela, seloNaCarteira, vazioDoCredito } from './creditoNaCarteira'

/** Task 72: a etiqueta do crédito (task 65) na carteira (A03 e B04) e o filtro da A03. */
describe('hub · crédito na carteira', () => {
	it('as opções são as do `CREDITOS_NA_CARTEIRA` da API, na mesma ordem', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'hub', 'repositories', 'LeiturasDoHub.ts'),
			'utf-8',
		)
		const bloco = (
			fonte.match(/export const CREDITOS_NA_CARTEIRA = \[([^\]]+)\]/) as RegExpMatchArray
		)[1] as string
		const daApi = [...bloco.matchAll(/'([A-Z_]+)'/g)].map(m => m[1])
		expect(CREDITOS_NA_CARTEIRA.map(c => c.id as string)).toEqual(daApi as string[])
	})

	it('o crédito troca o selo da etapa; sem ele, o selo é o da etapa', () => {
		const financiamento = { rotulo: 'Financiamento', tom: 'info' } as const
		expect(seloNaCarteira(financiamento, 'NAO_APROVADO')).toEqual({
			rotulo: 'Crédito não aprovado',
			tom: 'danger',
		})
		expect(seloNaCarteira(financiamento, 'AGUARDANDO_ANALISE')).toEqual({
			rotulo: 'Aguardando análise',
			tom: 'warn',
		})
		expect(seloNaCarteira(financiamento, null)).toBe(financiamento)
		expect(seloNaCarteira(financiamento, undefined)).toBe(financiamento)
	})

	/** A API mais nova que o site: o valor que ele não conhece não derruba a linha, fica a etapa. */
	it('o crédito que o site não conhece deixa o selo da etapa', () => {
		const financiamento = { rotulo: 'Financiamento', tom: 'info' } as const
		expect(seloNaCarteira(financiamento, 'CREDITO_DO_FUTURO')).toBe(financiamento)
	})

	it('a frase da carteira vazia pelo filtro do crédito', () => {
		expect(vazioDoCredito('AGUARDANDO_ANALISE')).toBe('Nenhum cliente esperando a análise de crédito.')
		expect(vazioDoCredito('NAO_APROVADO')).toBe('Nenhum cliente com o crédito não aprovado.')
	})

	/** Review da #192: o crédito da URL só aparece escolhido se a leitura diz que o aplicou. */
	it('o crédito escolhido na tela é o pedido e aplicado; o que a leitura não aplicou fica em "Todo crédito"', () => {
		expect(creditoNaTela('AGUARDANDO_ANALISE', { credito: 'AGUARDANDO_ANALISE' })).toBe('AGUARDANDO_ANALISE')
		expect(creditoNaTela('AGUARDANDO_ANALISE', { credito: null })).toBeNull()
		expect(creditoNaTela('AGUARDANDO_ANALISE', { credito: 'NAO_APROVADO' })).toBeNull()
		expect(creditoNaTela(null, { credito: null })).toBeNull()
	})

	/**
	 * P2 da revisão final da 125-A: com a leitura do caminho anterior à vista (a nova ainda lê), vale o crédito da URL, o
	 * pedido em voo; o eco só decide quando a leitura do pedido chega.
	 */
	it('com a leitura do caminho anterior à vista, o crédito da URL continua escolhido', () => {
		expect(creditoNaTela('AGUARDANDO_ANALISE', { credito: null }, true)).toBe('AGUARDANDO_ANALISE')
		expect(creditoNaTela('AGUARDANDO_ANALISE', { credito: 'NAO_APROVADO' }, true)).toBe('AGUARDANDO_ANALISE')
		expect(creditoNaTela(null, { credito: 'NAO_APROVADO' }, true)).toBeNull()
		// a leitura do pedido que chegou: o eco decide de novo
		expect(creditoNaTela('AGUARDANDO_ANALISE', { credito: null }, false)).toBeNull()
	})
})

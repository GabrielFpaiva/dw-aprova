import { describe, expect, it } from 'bun:test'
import { ETAPA_CLIENTE, rotuloNoCabecalho, SITUACAO_NEGOCIACAO } from './etapas'

describe('hub · rótulo da etapa no cabeçalho de detalhe', () => {
	/** O pen escreve "Financiamento" nas listas (A03, A05, B04) e o nome longo nos cabeçalhos (A04, B08). */
	it('no cabeçalho, o financiamento ganha o nome longo, com o mesmo tom', () => {
		expect(rotuloNoCabecalho('FINANCIAMENTO', SITUACAO_NEGOCIACAO.FINANCIAMENTO)).toEqual({
			rotulo: 'Financiamento em andamento',
			tom: 'info',
		})
		expect(rotuloNoCabecalho('FINANCIAMENTO', ETAPA_CLIENTE.FINANCIAMENTO).rotulo).toBe(
			'Financiamento em andamento',
		)
	})
	it('as outras etapas ficam como nas listas, e as listas não mudam', () => {
		expect(rotuloNoCabecalho('CONTRATO_ASSINADO', SITUACAO_NEGOCIACAO.CONTRATO_ASSINADO)).toBe(
			SITUACAO_NEGOCIACAO.CONTRATO_ASSINADO,
		)
		expect(SITUACAO_NEGOCIACAO.FINANCIAMENTO.rotulo).toBe('Financiamento')
	})
})

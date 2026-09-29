import { describe, expect, it } from 'bun:test'
import {
	avisoDaAcaoDoFinanciamento,
	avisoDaDecisao,
	avisoDoRetorno,
	SIMULACAO_SALVA,
} from './avisosDeSucesso'

/**
 * Supertask de 29/09, A8 item 5: as ações do percurso que terminavam caladas passam a avisar em
 * verde (`AvisoFlutuante`), como o anexo da B09, o envio da C02 e a entrega da B08 já faziam.
 */
describe('hub · o aviso de sucesso de cada ação', () => {
	it('a decisão do correspondente sobre o documento diz qual foi e de qual documento', () => {
		expect(avisoDaDecisao('aprovar', 'RG ou CNH')).toBe('Documento aprovado: RG ou CNH.')
		expect(avisoDaDecisao('devolver', 'Comprovante de renda')).toBe(
			'Documento devolvido ao corretor: Comprovante de renda.',
		)
	})

	it('a simulação salva', () => {
		expect(SIMULACAO_SALVA).toBe('Simulação salva no processo.')
	})

	it('o retorno diz se foi conformidade, inconformidade ou correção pedida ao corretor', () => {
		expect(avisoDoRetorno({ tipo: 'CONFORMIDADE', paraOCorretor: true })).toBe('Conformidade registrada.')
		expect(avisoDoRetorno({ tipo: 'INCONFORMIDADE', paraOCorretor: false })).toBe(
			'Inconformidade registrada.',
		)
		expect(avisoDoRetorno({ tipo: 'INCONFORMIDADE', paraOCorretor: true })).toBe(
			'Inconformidade registrada: a correção foi pedida ao corretor.',
		)
	})

	it('as ações do financiamento do corretor, pelo caminho da rota', () => {
		expect(avisoDaAcaoDoFinanciamento('/negociacoes/n1/documentacao-anexada')).toBe(
			'Documentação enviada ao correspondente.',
		)
		expect(avisoDaAcaoDoFinanciamento('/processos-caixa/p1/aceite')).toBe('Aceite da simulação registrado.')
		expect(avisoDaAcaoDoFinanciamento('/processos-caixa/p1/contrato-assinado')).toBe(
			'Contrato assinado registrado.',
		)
		expect(avisoDaAcaoDoFinanciamento('/processos-caixa/p1/retornos/r1/resolucao')).toBe(
			'Correção registrada: o processo volta ao correspondente.',
		)
	})

	it('caminho que não é de ação conhecida não avisa', () => {
		expect(avisoDaAcaoDoFinanciamento('/negociacoes/n1/cancelamento')).toBeNull()
	})
})

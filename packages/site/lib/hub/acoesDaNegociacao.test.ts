import { describe, expect, it } from 'bun:test'
import { acoesDaNegociacao, type LeituraParaAcoes } from './acoesDaNegociacao'

const base: LeituraParaAcoes = { etapa: 'INICIADA', financiamento: null, solicitacao: null }

describe('hub · ações da B08 pela etapa (fase 1E, decisão 13)', () => {
	it('em INICIADA sem processo: trocar e cancelar, sem aviso', () => {
		expect(acoesDaNegociacao(base)).toMatchObject({
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
		})
	})
	it('com processo vivo, a troca some; cancelar continua', () => {
		expect(
			acoesDaNegociacao({
				...base,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				financiamento: { etapa: 'EM_ANALISE' },
			}),
		).toMatchObject({ trocar: 'oculto', cancelar: 'ligado', avisarDesistencia: false })
	})
	it('com pedido antigo pendente, troca e cancelamento aparecem desligados', () => {
		expect(acoesDaNegociacao({ ...base, solicitacao: { tipo: 'CANCELAMENTO' } })).toMatchObject({
			trocar: 'desligado',
			cancelar: 'desligado',
			avisarDesistencia: false,
		})
	})
	it('em CONTRATO_ASSINADO, só o aviso ao Dono', () => {
		expect(acoesDaNegociacao({ ...base, etapa: 'CONTRATO_ASSINADO' })).toMatchObject({
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: true,
		})
	})
	it('encerrada, nada', () => {
		for (const etapa of ['IMOVEL_ENTREGUE', 'CANCELADA'] as const)
			expect(acoesDaNegociacao({ ...base, etapa })).toMatchObject({
				trocar: 'oculto',
				cancelar: 'oculto',
				avisarDesistencia: false,
			})
	})
})

describe('hub · ações da 1D na B08 (fase 1E-b, decisão 13)', () => {
	it('sem processo vivo, antes do contrato: sinalizar a documentação anexada', () => {
		expect(acoesDaNegociacao(base).sinalizarDocumentacao).toBe('ligado')
		expect(acoesDaNegociacao({ ...base, etapa: 'FINANCIAMENTO_EM_ANDAMENTO' }).sinalizarDocumentacao).toBe(
			'ligado',
		)
	})
	it('com processo vivo, ou depois do contrato, não há o que sinalizar', () => {
		expect(acoesDaNegociacao({ ...base, financiamento: { etapa: 'EM_ANALISE' } }).sinalizarDocumentacao).toBe(
			'oculto',
		)
		expect(acoesDaNegociacao({ ...base, etapa: 'CONTRATO_ASSINADO' }).sinalizarDocumentacao).toBe('oculto')
	})
	/** A sinalização da 1D não olha pedido antigo (`SinalizarDocumentacaoAnexada`): o botão não desliga. */
	it('pedido antigo pendente não afeta a sinalização', () => {
		expect(acoesDaNegociacao({ ...base, solicitacao: { tipo: 'CANCELAMENTO' } }).sinalizarDocumentacao).toBe(
			'ligado',
		)
	})
	it('registrar o contrato só com o processo em CONTRATO_EMITIDO', () => {
		expect(
			acoesDaNegociacao({ ...base, financiamento: { etapa: 'CONTRATO_EMITIDO' } }).registrarContrato,
		).toBe(true)
		for (const etapa of ['EM_ANALISE', 'APROVADO', 'PENDENCIA'])
			expect(acoesDaNegociacao({ ...base, financiamento: { etapa } }).registrarContrato).toBe(false)
		expect(acoesDaNegociacao(base).registrarContrato).toBe(false)
	})
})

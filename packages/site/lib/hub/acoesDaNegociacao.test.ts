import { describe, expect, it } from 'bun:test'
import { acoesDaNegociacao, type LeituraParaAcoes } from './acoesDaNegociacao'

const base: LeituraParaAcoes = { etapa: 'INICIADA', financiamento: null, solicitacao: null }

describe('hub · ações da B08 pela etapa (fase 1E, decisão 13)', () => {
	it('em INICIADA sem processo: trocar e cancelar, sem aviso', () => {
		expect(acoesDaNegociacao(base)).toEqual({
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
		).toEqual({ trocar: 'oculto', cancelar: 'ligado', avisarDesistencia: false })
	})
	it('com pedido antigo pendente, troca e cancelamento aparecem desligados', () => {
		expect(acoesDaNegociacao({ ...base, solicitacao: { tipo: 'CANCELAMENTO' } })).toEqual({
			trocar: 'desligado',
			cancelar: 'desligado',
			avisarDesistencia: false,
		})
	})
	it('em CONTRATO_ASSINADO, só o aviso ao Dono', () => {
		expect(acoesDaNegociacao({ ...base, etapa: 'CONTRATO_ASSINADO' })).toEqual({
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: true,
		})
	})
	it('encerrada, nada', () => {
		for (const etapa of ['IMOVEL_ENTREGUE', 'CANCELADA'] as const)
			expect(acoesDaNegociacao({ ...base, etapa })).toEqual({
				trocar: 'oculto',
				cancelar: 'oculto',
				avisarDesistencia: false,
			})
	})
})

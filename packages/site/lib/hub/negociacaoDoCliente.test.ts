import { describe, expect, it } from 'bun:test'
import type { EtapaCliente } from '@/components/hub/etapas'
import { ofereceAbrirNegociacao } from './negociacaoDoCliente'

describe('ofereceAbrirNegociacao', () => {
	it('oferece quando o cliente escolheu a unidade e ainda não negocia', () => {
		expect(ofereceAbrirNegociacao('UNIDADE_ESCOLHIDA')).toBe(true)
	})

	it.each<EtapaCliente>(['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'VISITA_AGENDADA'])(
		'não oferece antes da unidade escolhida (%s): o IniciarNegociacao recusaria',
		etapa => {
			expect(ofereceAbrirNegociacao(etapa)).toBe(false)
		},
	)

	it.each<EtapaCliente>([
		'NEGOCIACAO_INICIADA',
		'FINANCIAMENTO',
		'INCONFORME',
		'CONFORME',
		'CONTRATO_ASSINADO',
	])('não oferece com negociação viva (%s)', etapa => {
		expect(ofereceAbrirNegociacao(etapa)).toBe(false)
	})
})

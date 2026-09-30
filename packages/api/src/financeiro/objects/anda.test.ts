import { describe, expect, it } from 'bun:test'
import { EtapaFinanceiro, ORDEM_DO_FINANCEIRO } from '@financeiro/enums'
import { etapaNegociacao } from '@shared/db/drizzle/schema'
import { financeiroAnda } from './anda'

describe('financeiroAnda (task 69)', () => {
	it('anda em toda etapa menos a encerrada, com a negociação em qualquer etapa menos a cancelada', () => {
		for (const etapa of ORDEM_DO_FINANCEIRO)
			for (const daNegociacao of etapaNegociacao.enumValues)
				expect({ etapa, daNegociacao, anda: financeiroAnda(etapa, daNegociacao) }).toEqual({
					etapa,
					daNegociacao,
					anda: etapa !== EtapaFinanceiro.ENCERRADO && daNegociacao !== 'CANCELADA',
				})
	})

	it('a entregue anda: o pagamento costuma vir depois da entrega', () => {
		expect(financeiroAnda(EtapaFinanceiro.NOTA_EMITIDA, 'IMOVEL_ENTREGUE')).toBe(true)
	})
})

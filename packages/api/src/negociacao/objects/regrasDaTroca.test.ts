import { describe, expect, it } from 'bun:test'
import { EtapaNegociacao } from '@negociacao/enums'
import { exigirEtapaQueAdmiteTroca } from './regrasDaTroca'

describe('exigirEtapaQueAdmiteTroca', () => {
	for (const etapa of [EtapaNegociacao.INICIADA, EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO])
		it(`${etapa} admite troca`, () => {
			expect(() => exigirEtapaQueAdmiteTroca(etapa)).not.toThrow()
		})

	for (const etapa of [
		EtapaNegociacao.CONTRATO_ASSINADO,
		EtapaNegociacao.IMOVEL_ENTREGUE,
		EtapaNegociacao.CANCELADA,
	])
		it(`${etapa} não admite troca`, () => {
			expect(() => exigirEtapaQueAdmiteTroca(etapa)).toThrow('ETAPA_NAO_ADMITE_TROCA')
		})
})

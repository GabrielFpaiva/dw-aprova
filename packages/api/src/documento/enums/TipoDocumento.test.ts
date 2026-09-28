import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { exigidosNoOnboarding, QUANTIDADE_NO_ONBOARDING, TipoDocumento } from './TipoDocumento'

describe('TipoDocumento', () => {
	/**
	 * O onboarding pede quatro documentos do MESMO tipo — quatro contracheques, ou quatro
	 * extratos. É o que `DOCUMENTOS_EXIGIDOS = 4` da Jornada conta, e é por isso que o
	 * índice único do documento não pode valer onde não há negociação.
	 */
	it('o onboarding pede um tipo só, quatro vezes', () => {
		expect(exigidosNoOnboarding(TipoRenda.FORMAL)).toEqual([TipoDocumento.CONTRACHEQUE])
		expect(exigidosNoOnboarding(TipoRenda.INFORMAL)).toEqual([TipoDocumento.EXTRATO_BANCARIO])
		expect(QUANTIDADE_NO_ONBOARDING).toBe(4)
	})
})

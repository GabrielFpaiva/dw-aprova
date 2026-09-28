import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import {
	EXIGIDOS_NO_PROCESSO,
	exigidosNoOnboarding,
	QUANTIDADE_NO_ONBOARDING,
	TipoDocumento,
} from './TipoDocumento'

describe('TipoDocumento', () => {
	it('o processo exige nove tipos distintos — é o "7 de 9" da B09', () => {
		expect(EXIGIDOS_NO_PROCESSO).toHaveLength(9)
		expect(new Set(EXIGIDOS_NO_PROCESSO).size).toBe(9)
	})

	it('todo exigido no processo é um tipo conhecido', () => {
		for (const tipo of EXIGIDOS_NO_PROCESSO) {
			expect(Object.values(TipoDocumento)).toContain(tipo)
		}
	})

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

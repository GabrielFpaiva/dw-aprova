import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { PRAZOS_PADRAO, RegraOperacional } from './RegraOperacional'

const ADMIN = '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59'
const EM = new Date('2026-09-23T14:10:00-03:00')

describe('RegraOperacional', () => {
	it('nasce com os padrões do pen e sem autor', () => {
		const regra = RegraOperacional.padrao()
		expect(regra.prazos).toEqual({
			leadSemContatoDias: 2,
			processoParadoDias: 10,
			clienteSemContatoDias: 7,
			acessoAposFimDias: 30,
		})
		expect(regra.atualizadaEm).toBeNull()
		expect(regra.atualizadaPor).toBeNull()
	})

	it('alterar devolve antes e depois só dos campos que mudaram, e carimba quem e quando', () => {
		const regra = RegraOperacional.padrao()
		const mudanca = regra.alterar({ ...PRAZOS_PADRAO, processoParadoDias: 14 }, ADMIN, EM)
		expect(mudanca).toEqual({ antes: { processoParadoDias: 10 }, depois: { processoParadoDias: 14 } })
		expect(regra.prazos.processoParadoDias).toBe(14)
		expect(regra.atualizadaPor).toBe(ADMIN)
		expect(regra.atualizadaEm).toEqual(EM)
	})

	it('sem mudança recusa com REGRAS_SEM_MUDANCA e não toca em nada', () => {
		const regra = RegraOperacional.padrao()
		const { error } = tryCatch(() => regra.alterar({ ...PRAZOS_PADRAO }, ADMIN, EM))
		expect((error as BaseError).code).toBe('REGRAS_SEM_MUDANCA')
		expect(regra.atualizadaEm).toBeNull()
	})

	it('aceita 1 e 365; recusa 0, 366 e fração, dizendo o campo', () => {
		for (const valor of [1, 365]) {
			const regra = RegraOperacional.padrao()
			expect(() => regra.alterar({ ...PRAZOS_PADRAO, leadSemContatoDias: valor }, ADMIN, EM)).not.toThrow()
		}
		for (const valor of [0, 366, 2.5]) {
			const regra = RegraOperacional.padrao()
			const { error } = tryCatch(() =>
				regra.alterar({ ...PRAZOS_PADRAO, clienteSemContatoDias: valor }, ADMIN, EM),
			)
			expect((error as BaseError).code).toBe('REGRA_FORA_DO_INTERVALO')
			expect((error as BaseError).details).toEqual({ campo: 'clienteSemContatoDias', valor })
			expect(regra.prazos).toEqual(PRAZOS_PADRAO)
		}
	})
})

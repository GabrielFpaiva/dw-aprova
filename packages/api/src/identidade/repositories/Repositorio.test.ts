import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { SessaoDeIdentidade } from '@identidade/entities'
import { db } from '@shared/db/drizzle'
import { CLIENTE_ID, semearCliente, TABELAS, truncar } from '@test/support'
import {
	DrizzleSessaoDeIdentidadeRepository,
	MockSessaoDeIdentidadeRepository,
	type SessaoDeIdentidadeRepository,
} from './index'

const abrir = (sessaoDidit: string, agora = new Date()) =>
	SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit, consentimentoVersao: '2026-10', agora })

for (const [nome, criar] of [
	['mock', () => new MockSessaoDeIdentidadeRepository()],
	['drizzle', () => new DrizzleSessaoDeIdentidadeRepository()],
] as const) {
	describe(`repositório da identidade · ${nome}`, () => {
		let repo: SessaoDeIdentidadeRepository

		beforeEach(async () => {
			await truncar(TABELAS)
			await semearCliente()
			repo = criar()
		})
		afterAll(() => truncar(TABELAS))

		it('ida e volta, e a segunda abertura da mesma sessão não grava', async () => {
			const s = abrir('d-1')
			await db.transaction(async tx => {
				expect(await repo.insertIfNew(s, tx)).toBe(true)
				expect(await repo.insertIfNew(abrir('d-1'), tx)).toBe(false)
			})
			expect((await repo.findBySessaoDidit('d-1'))?.id.value).toBe(s.id.value)
			expect(await repo.countDoClienteDesde(CLIENTE_ID, new Date(Date.now() - 60_000))).toBe(1)
		})

		it('a decisão gravada volta com os scores, e entra na lista do que falta apagar', async () => {
			const s = abrir('d-2')
			s.decidir(
				{
					status: 'RECUSADA',
					resultado: 'ROSTO_NAO_CONFIRMADO',
					etapas: {
						documento: null,
						vida: { status: 'Declined', score: 12, riscos: ['LOW_LIVENESS_SCORE'] },
						rosto: null,
					},
				},
				new Date(),
			)
			await repo.save(s)
			const lida = await repo.findBySessaoDidit('d-2')
			expect(lida?.situacao).toBe('ROSTO_NAO_CONFIRMADO')
			expect(lida?.props().scores?.vida?.riscos).toEqual(['LOW_LIVENESS_SCORE'])
			expect((await repo.findPendentesDeApagar(10)).map(x => x.sessaoDidit)).toEqual(['d-2'])
			const travada = await db.transaction(tx => repo.findBySessaoDiditForUpdate('d-2', tx))
			expect(travada?.props()).toEqual(lida?.props())
		})

		it('a sessão sem decisão antiga aparece para a rotina; a nova não', async () => {
			await repo.save(abrir('d-3', new Date(Date.now() - 2 * 3600_000)))
			await repo.save(abrir('d-4'))
			const lista = await repo.findSemDecisaoAntesDe(new Date(Date.now() - 3600_000), 10)
			expect(lista.map(x => x.sessaoDidit)).toEqual(['d-3'])
			expect((await repo.findUltimaDoCliente(CLIENTE_ID))?.sessaoDidit).toBe('d-4')
		})
	})
}

import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import {
	ADMIN_ID,
	CORRETOR_ID,
	NEGOCIACAO_ID,
	OUTRO_CORRETOR,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import { AcessoDocumentoRepository, type NovaConcessao } from './AcessoDocumentoRepository'
import { DrizzleAcessoDocumentoRepository } from './DrizzleAcessoDocumentoRepository'
import { MockAcessoDocumentoRepository } from './MockAcessoDocumentoRepository'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

const concessao = (parcial: Partial<NovaConcessao> = {}): NovaConcessao => ({
	negociacaoId: NEGOCIACAO_ID,
	concedidoA: CORRETOR_ID,
	concedidoPor: ADMIN_ID,
	motivo: 'processo em conferência com a Caixa',
	expiraEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
	...parcial,
})

/**
 * `a porta não oferece jeito de revogar` é propriedade da classe abstrata — roda uma vez só,
 * fora do `contrato()` que se repete por implementação. O mesmo molde de
 * `EventoDocumentoRepository.test.ts`.
 */
describe('AcessoDocumentoRepository', () => {
	it('a porta não oferece jeito de revogar nem de apagar', () => {
		const metodos = Object.getOwnPropertyNames(AcessoDocumentoRepository.prototype)

		expect(metodos).not.toContain('revogar')
		expect(metodos).not.toContain('atualizar')
		expect(metodos).not.toContain('apagar')
	})
})

/**
 * O mesmo contrato nas duas implementações — mesmo molde de `DocumentoRepository.test.ts` e
 * `EventoDocumentoRepository.test.ts`. Sem isto o mock vira ficção: ele aceitaria uma
 * concessão de negociação inexistente, que o Drizzle recusaria pela FK, e um usecase
 * passaria no teste sem nunca exercitar o caminho real.
 */
function contrato(
	nome: string,
	repositorio: () => AcessoDocumentoRepository,
	preparar?: () => Promise<void>,
) {
	describe(`AcessoDocumentoRepository · contrato · ${nome}`, () => {
		beforeEach(async () => {
			await preparar?.()
		})

		it('sem concessão nenhuma, não alcança', async () => {
			const repo = repositorio()
			expect(await repo.temConcessaoViva(NEGOCIACAO_ID, CORRETOR_ID, new Date())).toBe(false)
		})

		it('concede, e o beneficiário passa a alcançar', async () => {
			const repo = repositorio()
			await repo.conceder(concessao())

			expect(await repo.temConcessaoViva(NEGOCIACAO_ID, CORRETOR_ID, new Date())).toBe(true)
		})

		it('uma concessão já vencida não conta', async () => {
			const repo = repositorio()
			await repo.conceder(concessao({ expiraEm: new Date(Date.now() - 1000) }))

			expect(await repo.temConcessaoViva(NEGOCIACAO_ID, CORRETOR_ID, new Date())).toBe(false)
		})

		it('a concessão é de quem recebeu, não de qualquer um da negociação', async () => {
			const repo = repositorio()
			await repo.conceder(concessao())

			expect(await repo.temConcessaoViva(NEGOCIACAO_ID, OUTRO_CORRETOR, new Date())).toBe(false)
		})
	})
}

contrato('Mock', () => new MockAcessoDocumentoRepository())

contrato(
	'Drizzle',
	() => new DrizzleAcessoDocumentoRepository(),
	async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await semearCliente()
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
	},
)

afterAll(async () => {
	await truncar(TABELAS)
})

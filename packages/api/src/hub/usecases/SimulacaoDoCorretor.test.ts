import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { negociacao as negociacaoTabela } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarProcessoCompleto,
	criarSimulacao,
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { SimulacaoDoCorretor } from './SimulacaoDoCorretor'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-30T15:00:00-03:00')

/**
 * Task 66 (decisão 8 da reunião de 29/09): a C04 aberta pelo corretor, no processo de uma negociação
 * da carteira dele. É o recorte da C02 que a C04 usa, e o id da negociação, para voltar à B08.
 */
describe('hub · C04 simulação pelo corretor', () => {
	let bed: TestBed
	const ler = (id: string, ctx = corretor) =>
		bed.resolve<SimulacaoDoCorretor>(SimulacaoDoCorretor).execute({ id }, ctx)
	const processo = (etapa: string, corretorId = CORRETOR_ID, protocolo: string | null = null) =>
		criarProcessoCompleto({
			cliente: 'Ana Paula Santos',
			correspondenteId: CORRESPONDENTE_ID,
			corretorId,
			processo: { etapa: etapa as never, protocolo },
		})

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('traz cliente, unidade, protocolo, a negociação, o limite da G05 e as simulações, a vigente primeiro', async () => {
		const { n, p } = await processo('SIMULACAO', CORRETOR_ID, '2026-0841')
		await criarSimulacao({
			processoId: p.id,
			registradaPor: CORRESPONDENTE_ID,
			parcelaEstimada: '1500.00',
			registradaEm: diasAtras(3, AGORA),
		})
		const segunda = await criarSimulacao({
			processoId: p.id,
			registradaPor: CORRETOR_ID,
			parcelaEstimada: '1847.00',
			registradaEm: diasAtras(1, AGORA),
		})

		const lida = await ler(p.id)

		expect(lida.processo).toEqual({
			id: p.id,
			negociacaoId: n.id,
			cliente: 'Ana Paula Santos',
			protocolo: '2026-0841',
			unidade: expect.stringMatching(/^Reserva do Vale · T2 · \d+$/),
		})
		expect(lida.limiteDeArquivoMb).toBe(10)
		expect(lida.simulacoes.map(s => [s.parcelaEstimada, s.vigente])).toEqual([
			['1847.00', true],
			['1500.00', false],
		])
		expect(lida.simulacoes[0]).toMatchObject({ id: segunda.id, prazoMeses: expect.any(Number) })
		expect(lida.acoes).toEqual(['CADASTRAR_SIMULACAO'])
	})

	it('a ação some depois do aceite, do envio e com a negociação encerrada, pela mesma regra da B08', async () => {
		// Task 87 (08/10): depois do aceite a volta à simulação é o "Refazer" do correspondente, na C02.
		const { p: aceito } = await processo('AGUARDANDO_ASSINATURA')
		expect((await ler(aceito.id)).acoes).toEqual([])
		const { p: enviado } = await processo('DOCUMENTACAO_ENVIADA')
		expect((await ler(enviado.id)).acoes).toEqual([])

		// Nos documentos recebidos, a simulação espera a análise de crédito (task 65).
		const { p: semCredito } = await processo('DOCUMENTOS_RECEBIDOS')
		expect((await ler(semCredito.id)).acoes).toEqual([])

		const { n, p } = await processo('ANALISE_CREDITO')
		expect((await ler(p.id)).acoes).toEqual(['CADASTRAR_SIMULACAO'])
		await db.update(negociacaoTabela).set({ etapa: 'CANCELADA' }).where(eq(negociacaoTabela.id, n.id))
		expect((await ler(p.id)).acoes).toEqual([])
	})

	it('processo de outra carteira responde não encontrado, como o inexistente', async () => {
		const { p } = await processo('SIMULACAO', OUTRO_CORRETOR)
		for (const id of [p.id, crypto.randomUUID()]) {
			const { error } = await tryCatchAsync(() => ler(id))
			expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
		}
	})

	/** #343 (gerente opera como corretor): o Gerente passa da checagem de papel; o correspondente tem a C02, não esta. */
	it('o Gerente passa da checagem de papel, e o correspondente (que tem a C02) é recusado', async () => {
		const { p } = await processo('SIMULACAO')

		const doGerente = await tryCatchAsync(() =>
			ler(p.id, { usuario: { id: ADMIN_ID, email: 'd@dw.com', papel: Papel.GERENTE } }),
		)
		expect((doGerente.error as BaseError | null)?.code).not.toBe('NAO_AUTORIZADO')

		const doCorrespondente = await tryCatchAsync(() =>
			ler(p.id, { usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }),
		)
		expect((doCorrespondente.error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})

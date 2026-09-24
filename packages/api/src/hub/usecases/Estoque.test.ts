import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarEmpreendimento,
	criarHistoricoDeUnidade,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { EstoquePorEmpreendimento } from './EstoquePorEmpreendimento'
import { UnidadesDoEmpreendimento } from './UnidadesDoEmpreendimento'

const adminImoveis = { usuario: { id: ADMIN_ID, email: 'imoveis@dw.com', papel: Papel.ADMIN_IMOVEIS } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')

describe('hub · A09/A10 estoque', () => {
	let bed: TestBed
	const estoque = (ctx = adminImoveis) =>
		bed.resolve<EstoquePorEmpreendimento>(EstoquePorEmpreendimento).execute({}, ctx)
	const unidades = (input: object) =>
		bed.resolve<UnidadesDoEmpreendimento>(UnidadesDoEmpreendimento).execute(input, adminImoveis)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	async function semear() {
		const vale = await criarEmpreendimento({ nome: 'Reserva do Vale', publicado: true })
		const serra = await criarEmpreendimento({ nome: 'Alto da Serra', publicado: false })
		const u = (emp: string, numero: string, estado: string, extra: Record<string, unknown> = {}) =>
			criarUnidade(emp, { bloco: 'T3', numero, estado: estado as never, ...extra })
		await u(vale.id, '101', 'DISPONIVEL')
		await u(vale.id, '102', 'DISPONIVEL')
		await u(vale.id, '704', 'EM_NEGOCIACAO')
		await u(vale.id, '806', 'RESERVADA')
		const vendida = await u(vale.id, '902', 'VENDIDA')
		const bloqueada = await u(vale.id, '1201', 'BLOQUEADA', { motivoBloqueio: 'Laudo de vistoria pendente' })
		await u(serra.id, '201', 'DISPONIVEL')
		await criarHistoricoDeUnidade({
			unidadeId: vendida.id,
			usuarioId: ADMIN_ID,
			de: 'RESERVADA',
			para: 'VENDIDA',
			criadoEm: diasAtras(3, AGORA),
		})
		await criarHistoricoDeUnidade({
			unidadeId: bloqueada.id,
			usuarioId: ADMIN_ID,
			de: 'DISPONIVEL',
			para: 'BLOQUEADA',
			motivo: 'Laudo de vistoria pendente',
			criadoEm: diasAtras(6, AGORA),
		})
		return { vale, bloqueada }
	}

	/**
	 * Regra mudada em 22/09, com a B10: o corretor **lê** o estoque — é a tela em que ele mostra
	 * o que há para vender. Ele continua sem poder mexer: bloquear e liberar unidade são do
	 * administrador de imóveis, e recusam o papel dele na porta daqueles usecases.
	 *
	 * O correspondente segue fora: o lado dele é a Caixa, não o estoque.
	 */
	it('corretor e administrador de imóveis leem o estoque; o correspondente não', async () => {
		expect(await estoque(corretor)).toBeDefined()
		expect(await estoque()).toBeDefined()
		expect(
			await erroDe(
				estoque({
					usuario: { id: randomUUID(), email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
				}),
			),
		).toMatchObject({ code: 'NAO_AUTORIZADO' })
	})

	it('A09: contagem por estado em cada empreendimento, e a situação de publicação', async () => {
		await semear()

		const { empreendimentos } = await estoque()

		expect(empreendimentos).toEqual([
			expect.objectContaining({ nome: 'Alto da Serra', unidades: 1, disponiveis: 1, publicado: false }),
			expect.objectContaining({
				nome: 'Reserva do Vale',
				unidades: 6,
				disponiveis: 2,
				emNegociacao: 1,
				reservadas: 1,
				vendidas: 1,
				bloqueadas: 1,
				publicado: true,
			}),
		])
	})

	it('A09: indicadores e as unidades bloqueadas com motivo e desde quando', async () => {
		await semear()

		const tela = await estoque()

		expect(tela.indicadores).toEqual({
			unidades: 7,
			disponiveis: 3,
			emNegociacao: 1,
			reservadas: 1,
			vendidasNoMes: 1,
			vendidasNoTotal: 1,
		})
		expect(tela.bloqueadas).toEqual([
			expect.objectContaining({
				unidade: 'Reserva do Vale · T3 · 1201',
				motivo: 'Laudo de vistoria pendente',
				desdeEm: diasAtras(6, AGORA),
			}),
		])
	})

	it('A10: as unidades do empreendimento, a contagem por estado e a ação que cada uma admite', async () => {
		const { vale } = await semear()

		const tela = await unidades({ empreendimentoId: vale.id })

		expect(tela.empreendimento).toMatchObject({ nome: 'Reserva do Vale', publicado: true })
		expect(tela.contagem).toEqual({
			TODAS: 6,
			DISPONIVEL: 2,
			EM_NEGOCIACAO: 1,
			RESERVADA: 1,
			VENDIDA: 1,
			BLOQUEADA: 1,
		})
		const acao = Object.fromEntries(tela.unidades.map(u => [u.numero, u.acao]))
		expect(acao).toEqual({
			'101': 'BLOQUEAR',
			'102': 'BLOQUEAR',
			'704': 'BLOQUEAR',
			'806': 'BLOQUEAR',
			'902': null,
			'1201': 'LIBERAR',
		})
	})

	it('A10: filtra por estado; empreendimento que não existe é 404 com nome', async () => {
		const { vale } = await semear()

		expect(
			(await unidades({ empreendimentoId: vale.id, estado: 'DISPONIVEL' })).unidades.map(u => u.numero),
		).toEqual(['101', '102'])
		expect(await erroDe(unidades({ empreendimentoId: randomUUID() }))).toMatchObject({
			code: 'EMPREENDIMENTO_NAO_ENCONTRADO',
		})
	})
})

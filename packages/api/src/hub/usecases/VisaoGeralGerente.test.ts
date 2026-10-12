import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarConvite,
	criarEmpreendimento,
	criarEvento,
	criarNegociacao,
	criarPedidoTitular,
	criarSolicitacao,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { VisaoGeralGerente } from './VisaoGeralGerente'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-23T15:00:00-03:00')

/**
 * A visão geral do Gerente (spec do Hub sem admin, "Telas › Gerente"): equipe, liberações pendentes,
 * avisos de desistência e pedidos do titular vencendo em até 3 dias. Fase 2D, parte da API.
 */
describe('hub · visão geral do Gerente', () => {
	let bed: TestBed
	const ler = (ctx: object = gerente) => bed.resolve<VisaoGeralGerente>(VisaoGeralGerente).execute({}, ctx)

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

	const negociacaoDe = async (
		nome: string,
		etapa: 'INICIADA' | 'CONTRATO_ASSINADO' | 'CANCELADA' = 'INICIADA',
	) => {
		const c = await criarCliente({ nome, corretorId: CORRETOR_ID })
		const u = await criarUnidade((await criarEmpreendimento()).id)
		const n = await criarNegociacao({
			clienteId: c.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			etapa,
			...(etapa === 'CANCELADA' ? { encerradaEm: AGORA, motivoEncerramento: 'desistiu' } : {}),
		})
		return { c, n }
	}

	it('a equipe: corretores e correspondentes ativos, e convites esperando', async () => {
		await criarConvite({ criadoPor: ADMIN_ID })

		const { equipe } = await ler()

		expect(equipe).toEqual({ corretoresAtivos: 2, correspondentesAtivos: 1, convitesPendentes: 1 })
	})

	/** A mesma régua da Equipe (A11): o convite vencido continua lá, para o Gerente reenviar. */
	it('o convite vencido e não aceito conta como pendente, como na Equipe', async () => {
		await criarConvite({ criadoPor: ADMIN_ID, expiraEm: new Date(Date.now() - 24 * 60 * 60 * 1000) })
		await criarConvite({ criadoPor: ADMIN_ID, aceitoEm: new Date() })

		const { equipe } = await ler()

		expect(equipe.convitesPendentes).toBe(1)
	})

	it('as liberações de acesso pendentes, com o cliente e quem pediu', async () => {
		const { n } = await negociacaoDe('Ana Paula Santos', 'CANCELADA')
		await criarSolicitacao({
			negociacaoId: n.id,
			solicitanteId: CORRETOR_ID,
			tipo: 'LIBERACAO_DE_ACESSO',
			motivo: 'conferir com a Caixa',
		})
		await criarSolicitacao({
			negociacaoId: n.id,
			solicitanteId: CORRETOR_ID,
			tipo: 'LIBERACAO_DE_ACESSO',
			estado: 'APROVADA',
		})

		const { liberacoes } = await ler()

		expect(liberacoes).toHaveLength(1)
		expect(liberacoes[0]).toMatchObject({
			negociacaoId: n.id,
			cliente: 'Ana Paula Santos',
			solicitante: 'Corretor de Teste',
			motivo: 'conferir com a Caixa',
		})
	})

	/** É aviso, não solicitação (decisão 7a): some quando o Gerente cancela a negociação. */
	it('os avisos de desistência das negociações que seguem em contrato assinado', async () => {
		const segue = await negociacaoDe('Marcos Vieira', 'CONTRATO_ASSINADO')
		const cancelada = await negociacaoDe('Júlia Souza', 'CANCELADA')
		for (const { n, c } of [segue, cancelada]) {
			await criarEvento({
				acao: 'avisar_desistencia',
				entidade: 'negociacao',
				entidadeId: n.id,
				clienteId: c.id,
				autorTipo: 'USUARIO',
				autorId: CORRETOR_ID,
				dados: { etapa: 'CONTRATO_ASSINADO', motivo: 'perdeu o emprego' },
				em: diasAtras(1, AGORA),
			})
		}

		const { desistencias } = await ler()

		expect(desistencias).toEqual([
			{
				negociacaoId: segue.n.id,
				cliente: 'Marcos Vieira',
				corretor: 'Corretor de Teste',
				motivo: 'perdeu o emprego',
				avisadaEm: diasAtras(1, AGORA),
			},
		])
	})

	/**
	 * Task 35: o "Manter venda" do Gerente tira o aviso da A01, sem estado novo. Um aviso novo do corretor
	 * depois dele volta a aparecer; com dois avisos e um "manter" entre eles, só o mais novo conta.
	 */
	it('o aviso some depois do "manter venda", e volta com um aviso novo', async () => {
		const { n, c } = await negociacaoDe('Marcos Vieira', 'CONTRATO_ASSINADO')
		const evento = (acao: string, dias: number, motivo: string, avisoId?: string) =>
			criarEvento({
				acao,
				entidade: 'negociacao',
				entidadeId: n.id,
				clienteId: c.id,
				autorTipo: 'USUARIO',
				autorId: acao === 'manter_venda' ? ADMIN_ID : CORRETOR_ID,
				// o "manter" cita o aviso que tratou (review da #250)
				dados: { etapa: 'CONTRATO_ASSINADO', motivo, ...(avisoId ? { avisoId } : {}) },
				em: diasAtras(dias, AGORA),
			})
		const aviso = await evento('avisar_desistencia', 3, 'perdeu o emprego')
		await evento('manter_venda', 2, 'renegociamos a entrada', aviso.id)
		expect((await ler()).desistencias).toEqual([])

		await evento('avisar_desistencia', 1, 'a parcela subiu')
		expect((await ler()).desistencias).toEqual([
			{
				negociacaoId: n.id,
				cliente: 'Marcos Vieira',
				corretor: 'Corretor de Teste',
				motivo: 'a parcela subiu',
				avisadaEm: diasAtras(1, AGORA),
			},
		])
	})

	it('os pedidos do titular que vencem em até 3 dias, vencidos inclusive', async () => {
		const c = await criarCliente({ nome: 'Ana Paula Santos' })
		const vencendo = await criarPedidoTitular({
			clienteId: c.id,
			registradoPor: ADMIN_ID,
			recebidoEm: diasAtras(13, AGORA),
		})
		const vencido = await criarPedidoTitular({
			clienteId: c.id,
			registradoPor: ADMIN_ID,
			recebidoEm: diasAtras(16, AGORA),
		})
		await criarPedidoTitular({ clienteId: c.id, registradoPor: ADMIN_ID, recebidoEm: diasAtras(2, AGORA) })

		const { pedidosDoTitular } = await ler()

		expect(pedidosDoTitular.map(p => p.id).sort()).toEqual([vencendo.id, vencido.id].sort())
	})

	it('só o Gerente lê', async () => {
		expect(await erroDe(ler(corretor))).toMatchObject({ code: 'NAO_AUTORIZADO' })
	})
})

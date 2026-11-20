import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { DrizzleClienteRepository, MockClienteRepository } from '@cliente/repositories'
import { db } from '@shared/db/drizzle'
import { pedidoEliminacaoDoApp } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	eventosDe,
	semearCliente,
	semearEquipeCompleta,
	TABELAS,
	truncar,
} from '@test/support'
import { CanalPedido, EstadoPedido, MeioConfirmacao, MotivoRecusa, TipoPedido } from '@titular/enums'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import {
	DrizzlePedidoDoAppRepository,
	DrizzlePedidoDoTitularRepository,
	MockPedidoDoAppRepository,
	MockPedidoDoTitularRepository,
	type PedidoDoAppRepository,
	type PedidoDoTitularRepository,
} from '@titular/repositories'
import { sql } from 'drizzle-orm'
import {
	AcolherPedidoDoApp,
	ConfirmarIdentidade,
	IniciarAnalise,
	ListarPedidosDoApp,
	ObterMeuPedidoDeEliminacao,
	PedirEliminacaoDaConta,
} from './index'

const codigo = (erro: unknown) => (erro as BaseError<string>).code
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const SEM_EMAIL = { canal: null }

describe('titular · eliminação da conta pelo app (Apple 5.1.1(v))', () => {
	let doApp: MockPedidoDoAppRepository
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let clienteId: string

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		doApp = new MockPedidoDoAppRepository()
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		const cliente = Cliente.create({ cpf: '52998224725', corretorId: ADMIN_ID })
		await clientes.save(cliente)
		clienteId = cliente.id.value
	})

	const pedir = (ctx: object = { clienteId }) =>
		new PedirEliminacaoDaConta(doApp, pedidos, clientes).execute({}, ctx)
	const ver = (ctx: object = { clienteId }) => new ObterMeuPedidoDeEliminacao(doApp, pedidos).execute({}, ctx)
	const acolher = (id: string) => new AcolherPedidoDoApp(doApp, pedidos).execute({ id }, gerente)
	const emAnalise = async (id: string) => {
		const { pedidoId } = await acolher(id)
		await new ConfirmarIdentidade(pedidos).execute(
			{ id: pedidoId, meio: MeioConfirmacao.CONTATO_CADASTRADO },
			gerente,
		)
		await new IniciarAnalise(pedidos).execute({ id: pedidoId }, gerente)
		return pedidoId
	}

	describe('PedirEliminacaoDaConta', () => {
		it('registra o pedido do próprio cliente, sem criar ainda o pedido do titular', async () => {
			const { pedidoId, situacao } = await pedir()

			const [aberto] = await doApp.naoAcolhidos()
			expect(aberto).toMatchObject({ id: pedidoId, clienteId, pedidoId: null })
			expect(situacao).toBe('RECEBIDO')
		})

		it('a auditoria leva só tipo e canal', async () => {
			const { pedidoId } = await pedir()

			const [evento] = await eventosDe('pedir_eliminacao_da_conta')
			expect(evento).toMatchObject({
				entidadeId: pedidoId,
				clienteId,
				dados: { tipo: TipoPedido.ELIMINACAO, canal: CanalPedido.APP },
			})
		})

		it('é idempotente: com pedido aberto, devolve o mesmo em vez de criar outro', async () => {
			const primeiro = await pedir()
			const segundo = await pedir()

			expect(segundo.pedidoId).toBe(primeiro.pedidoId)
			expect(await doApp.naoAcolhidos()).toHaveLength(1)
		})

		it('acolhido e ainda em andamento também é o mesmo pedido', async () => {
			const { pedidoId } = await pedir()
			await acolher(pedidoId)

			expect((await pedir()).pedidoId).toBe(pedidoId)
		})

		it('depois de um pedido encerrado, o cliente pode pedir de novo', async () => {
			const { pedidoId } = await pedir()
			const titular = await acolher(pedidoId)
			const pedido = await pedidos.findById(titular.pedidoId)
			pedido?.recusar(MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA, 'c', 'não confirmou', SEM_EMAIL, ADMIN_ID)
			if (pedido) await pedidos.save(pedido)

			expect((await pedir()).pedidoId).not.toBe(pedidoId)
		})

		it('sem token de cliente, recusa; o clienteId nunca vem do corpo', async () => {
			const { error } = await tryCatchAsync(() => pedir(gerente))
			expect(codigo(error)).toBe('NAO_AUTENTICADO')
			const { error: erroLeitura } = await tryCatchAsync(() => ver({}))
			expect(codigo(erroLeitura)).toBe('NAO_AUTENTICADO')
		})

		it('cliente que não existe: CLIENTE_NAO_ENCONTRADO', async () => {
			const { error } = await tryCatchAsync(() =>
				pedir({ clienteId: '00000000-0000-4000-8000-000000000000' }),
			)
			expect(codigo(error)).toBe('CLIENTE_NAO_ENCONTRADO')
		})
	})

	describe('ObterMeuPedidoDeEliminacao', () => {
		it('sem pedido, devolve nulo', async () => {
			expect(await ver()).toEqual({ pedido: null })
		})

		it('recebido enquanto a equipe não acolhe, depois em análise', async () => {
			const { pedidoId } = await pedir()
			expect((await ver()).pedido?.situacao).toBe('RECEBIDO')

			await emAnalise(pedidoId)
			expect((await ver()).pedido?.situacao).toBe('EM_ANALISE')
		})

		it('respondido é concluído', async () => {
			const { pedidoId } = await pedir()
			const titular = await emAnalise(pedidoId)
			const pedido = await pedidos.findById(titular)
			pedido?.responder('feito', SEM_EMAIL, ADMIN_ID)
			if (pedido) await pedidos.save(pedido)

			expect((await ver()).pedido?.situacao).toBe('CONCLUIDO')
		})

		it('recusa por obrigação legal vira "mantido", sem texto da equipe', async () => {
			const { pedidoId } = await pedir()
			const titular = await emAnalise(pedidoId)
			const pedido = await pedidos.findById(titular)
			pedido?.recusar(
				MotivoRecusa.PROCESSO_NA_CAIXA,
				'complemento interno',
				'texto interno',
				SEM_EMAIL,
				ADMIN_ID,
			)
			if (pedido) await pedidos.save(pedido)

			const lido = await ver()
			expect(lido.pedido?.situacao).toBe('MANTIDO_POR_OBRIGACAO_LEGAL')
			expect(JSON.stringify(lido)).not.toContain('interno')
		})

		it('só o pedido do próprio cliente', async () => {
			await pedir()
			const outro = Cliente.create({ cpf: '11144477735', corretorId: ADMIN_ID })
			await clientes.save(outro)
			expect(await ver({ clienteId: outro.id.value })).toEqual({ pedido: null })
		})
	})

	describe('o lado da equipe', () => {
		it('lista só os pedidos que esperam acolhimento', async () => {
			const { pedidoId } = await pedir()
			expect(await new ListarPedidosDoApp(doApp).execute({}, gerente)).toEqual({
				pedidos: [{ id: pedidoId, clienteId, recebidoEm: expect.any(Date) }],
			})

			await acolher(pedidoId)
			expect((await new ListarPedidosDoApp(doApp).execute({}, gerente)).pedidos).toEqual([])
		})

		it('acolher cria o pedido ELIMINACAO do cliente, canal APP, com o prazo contado do pedido do app', async () => {
			const { pedidoId } = await pedir()
			const [aberto] = await doApp.naoAcolhidos()

			const titular = await acolher(pedidoId)

			const pedido = await pedidos.findById(titular.pedidoId)
			expect(pedido).toMatchObject({
				tipo: TipoPedido.ELIMINACAO,
				canal: CanalPedido.APP,
				estado: EstadoPedido.RECEBIDO,
			})
			expect(pedido?.clienteId?.value).toBe(clienteId)
			expect(pedido?.registradoPor.value).toBe(ADMIN_ID)
			expect(pedido?.recebidoEm).toEqual(aberto?.recebidoEm as Date)
		})

		it('acolher duas vezes devolve o mesmo pedido', async () => {
			const { pedidoId } = await pedir()
			const a = await acolher(pedidoId)
			const b = await acolher(pedidoId)
			expect(b.pedidoId).toBe(a.pedidoId)
		})

		it('pedido do app que não existe: PEDIDO_DO_APP_NAO_ENCONTRADO', async () => {
			const { error } = await tryCatchAsync(() => acolher('00000000-0000-4000-8000-000000000000'))
			expect(codigo(error)).toBe('PEDIDO_DO_APP_NAO_ENCONTRADO')
		})

		it('só quem atende o titular acolhe e lista', async () => {
			const corretor = { usuario: { id: ADMIN_ID, email: 'c@dw.com', papel: 'CORRETOR' as never } }
			const { error } = await tryCatchAsync(() => new ListarPedidosDoApp(doApp).execute({}, corretor))
			expect(codigo(error)).toBe('NAO_AUTORIZADO')
		})
	})
})

/** Integração: as travas, o índice parcial e a FK só existem no Postgres. */
describe('titular · eliminação da conta · Postgres', () => {
	const doApp: PedidoDoAppRepository = new DrizzlePedidoDoAppRepository()
	const pedidos: PedidoDoTitularRepository = new DrizzlePedidoDoTitularRepository()
	const clientes = new DrizzleClienteRepository()
	const pedir = () =>
		new PedirEliminacaoDaConta(doApp, pedidos, clientes).execute({}, { clienteId: CLIENTE_ID })

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await semearCliente()
	})

	/** Um clique já travou o cliente e gravou o pedido, mas ainda não confirmou; o outro começa no meio. */
	it('dois cliques ao mesmo tempo criam um pedido só', async () => {
		let segundo: Promise<{ pedidoId: string }> | undefined

		const primeiro = await db.transaction(async tx => {
			await clientes.findByIdForUpdate(CLIENTE_ID, tx)
			segundo = pedir()
			await new Promise(r => setTimeout(r, 150))
			const id = '5f0c2a52-1d6e-4b7c-9a38-7e2b4d9c1a10'
			await doApp.insert({ id, clienteId: CLIENTE_ID, recebidoEm: new Date(), pedidoId: null }, tx)
			return id
		})

		expect((await segundo)?.pedidoId).toBe(primeiro)
		expect(await db.select().from(pedidoEliminacaoDoApp)).toHaveLength(1)
	})

	it('o banco recusa dois pedidos do mesmo cliente à espera de acolhimento', async () => {
		await pedir()
		const { error } = await tryCatchAsync(async () => {
			await db.insert(pedidoEliminacaoDoApp).values({
				id: '6a1d3b63-2e7f-4c8d-8b49-8f3c5e0d2b21',
				clienteId: CLIENTE_ID,
				recebidoEm: new Date(),
			})
		})
		expect(error).toBeDefined()
	})

	it('a equipe acolhe e atende pelo fluxo de sempre; o app lê o estado', async () => {
		const { pedidoId } = await pedir()
		const acolhido = await new AcolherPedidoDoApp(doApp, pedidos).execute({ id: pedidoId }, gerente)
		await new ConfirmarIdentidade(pedidos).execute(
			{ id: acolhido.pedidoId, meio: MeioConfirmacao.CONTATO_CADASTRADO },
			gerente,
		)
		await new IniciarAnalise(pedidos).execute({ id: acolhido.pedidoId }, gerente)

		const lido = await new ObterMeuPedidoDeEliminacao(doApp, pedidos).execute({}, { clienteId: CLIENTE_ID })
		expect(lido.pedido?.situacao).toBe('EM_ANALISE')
		expect((await pedidos.findById(acolhido.pedidoId))?.canal).toBe(CanalPedido.APP)
		const [evento] = await eventosDe('acolher_pedido_do_app')
		expect(evento).toMatchObject({ clienteId: CLIENTE_ID, dados: { tipo: 'ELIMINACAO', canal: 'APP' } })
	})

	it('dois acolhimentos ao mesmo tempo geram um pedido só', async () => {
		const { pedidoId } = await pedir()
		const uc = () => new AcolherPedidoDoApp(doApp, pedidos).execute({ id: pedidoId }, gerente)

		const [a, b] = await Promise.all([uc(), uc()])

		expect(a.pedidoId).toBe(b.pedidoId)
		const { rows } = (await db.execute(sql`select count(*)::int as n from pedido_titular`)) as unknown as {
			rows: { n: number }[]
		}
		expect(rows[0]?.n).toBe(1)
	})
})

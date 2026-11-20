import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { DrizzleClienteRepository, MockClienteRepository } from '@cliente/repositories'
import { db } from '@shared/db/drizzle'
import { pedidoTitular } from '@shared/db/drizzle/schema'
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
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, MeioConfirmacao, MotivoRecusa, TipoPedido } from '@titular/enums'
import { DrizzlePedidoDoTitularRepository, MockPedidoDoTitularRepository } from '@titular/repositories'
import { sql } from 'drizzle-orm'
import { ObterMeuPedidoDeEliminacao, PedirEliminacaoDaConta } from './index'

const codigo = (erro: unknown) => (erro as BaseError<string>).code
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: 'GERENTE' as const } }
const SEM_EMAIL = { canal: null }

describe('titular · eliminação da conta pelo app (Apple 5.1.1(v))', () => {
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let clienteId: string

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		const cliente = Cliente.create({ cpf: '52998224725', corretorId: ADMIN_ID })
		await clientes.save(cliente)
		clienteId = cliente.id.value
	})

	const pedir = (ctx: object = { clienteId }) =>
		new PedirEliminacaoDaConta(pedidos, clientes).execute({}, ctx)
	const ver = (ctx: object = { clienteId }) => new ObterMeuPedidoDeEliminacao(pedidos).execute({}, ctx)

	it('abre um pedido ELIMINACAO do próprio cliente, pelo canal APP, ainda sem identidade confirmada', async () => {
		const { pedidoId, situacao } = await pedir()

		const pedido = await pedidos.findById(pedidoId)
		expect(pedido).toMatchObject({ tipo: TipoPedido.ELIMINACAO, canal: CanalPedido.APP, estado: 'RECEBIDO' })
		expect(pedido?.clienteId?.value).toBe(clienteId)
		expect(pedido?.registradoPor).toBeNull()
		expect(pedido?.meioConfirmacao).toBeNull()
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
		expect(await pedidos.eventos(primeiro.pedidoId)).toHaveLength(1)
	})

	it('depois de um pedido encerrado, o cliente pode pedir de novo', async () => {
		const { pedidoId } = await pedir()
		const pedido = (await pedidos.findById(pedidoId)) as PedidoDoTitular
		pedido.recusar(MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA, 'c', 'texto', SEM_EMAIL, ADMIN_ID)
		await pedidos.save(pedido)

		expect((await pedir()).pedidoId).not.toBe(pedidoId)
	})

	it('sem token de cliente, recusa; o clienteId nunca vem do corpo', async () => {
		const { error } = await tryCatchAsync(() => pedir(gerente))
		expect(codigo(error)).toBe('NAO_AUTENTICADO')
		const { error: erroLeitura } = await tryCatchAsync(() => ver({}))
		expect(codigo(erroLeitura)).toBe('NAO_AUTENTICADO')
	})

	it('cliente que não existe: CLIENTE_NAO_ENCONTRADO', async () => {
		const { error } = await tryCatchAsync(() => pedir({ clienteId: '00000000-0000-4000-8000-000000000000' }))
		expect(codigo(error)).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	describe('ObterMeuPedidoDeEliminacao', () => {
		it('sem pedido, devolve nulo', async () => {
			expect(await ver()).toEqual({ pedido: null })
		})

		it('mostra recebido, em análise e mantido por obrigação legal, sem texto da equipe', async () => {
			const { pedidoId } = await pedir()
			expect((await ver()).pedido?.situacao).toBe('RECEBIDO')

			const pedido = (await pedidos.findById(pedidoId)) as PedidoDoTitular
			pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN_ID)
			pedido.iniciarAnalise(ADMIN_ID)
			await pedidos.save(pedido)
			expect((await ver()).pedido?.situacao).toBe('EM_ANALISE')

			pedido.recusar(
				MotivoRecusa.PROCESSO_NA_CAIXA,
				'complemento interno',
				'texto interno',
				SEM_EMAIL,
				ADMIN_ID,
			)
			await pedidos.save(pedido)
			const lido = await ver()
			expect(lido.pedido?.situacao).toBe('MANTIDO_POR_OBRIGACAO_LEGAL')
			expect(JSON.stringify(lido)).not.toContain('interno')
		})

		it('pedido respondido aparece como concluído', async () => {
			const { pedidoId } = await pedir()
			const pedido = (await pedidos.findById(pedidoId)) as PedidoDoTitular
			pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN_ID)
			pedido.iniciarAnalise(ADMIN_ID)
			pedido.responder('feito', SEM_EMAIL, ADMIN_ID)
			await pedidos.save(pedido)

			expect((await ver()).pedido?.situacao).toBe('CONCLUIDO')
		})

		it('só o pedido do próprio cliente', async () => {
			await pedir()
			const outro = Cliente.create({ cpf: '11144477735', corretorId: ADMIN_ID })
			await clientes.save(outro)
			expect(await ver({ clienteId: outro.id.value })).toEqual({ pedido: null })
		})
	})
})

/** Integração: a trava de concorrência e os CHECKs da migration 0080 só existem no Postgres. */
describe('titular · eliminação da conta · Postgres', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await semearCliente()
	})

	/** Um clique já travou o cliente e gravou o pedido, mas ainda não confirmou; o outro começa no meio. */
	it('dois cliques ao mesmo tempo criam um pedido só', async () => {
		const pedidos = new DrizzlePedidoDoTitularRepository()
		const clientes = new DrizzleClienteRepository()
		const outroClique = new PedirEliminacaoDaConta(pedidos, clientes)
		let segundo: Promise<{ pedidoId: string }> | undefined

		const primeiro = await db.transaction(async tx => {
			await clientes.findByIdForUpdate(CLIENTE_ID, tx)
			segundo = outroClique.execute({}, { clienteId: CLIENTE_ID })
			await new Promise(r => setTimeout(r, 150))
			const agora = new Date()
			const pedido = PedidoDoTitular.registrar(
				{
					clienteId: CLIENTE_ID,
					tipo: TipoPedido.ELIMINACAO,
					canal: CanalPedido.APP,
					descricao: 'primeiro clique',
					recebidoEm: agora,
					registradoPor: null,
				},
				agora,
			)
			await pedidos.save(pedido, tx)
			return pedido.id.value
		})

		expect((await segundo)?.pedidoId).toBe(primeiro)
		expect(await db.select().from(pedidoTitular)).toHaveLength(1)
	})

	it('grava sem usuário da equipe, e o banco recusa tirar o canal APP mantendo o usuário nulo', async () => {
		const pedidos = new DrizzlePedidoDoTitularRepository()
		const { pedidoId } = await new PedirEliminacaoDaConta(pedidos, new DrizzleClienteRepository()).execute(
			{},
			{ clienteId: CLIENTE_ID },
		)
		expect((await pedidos.findById(pedidoId))?.registradoPor).toBeNull()
		expect((await pedidos.eventos(pedidoId))[0]).toMatchObject({ tipo: 'RECEBIDO', autorId: null })

		const { error } = await tryCatchAsync(async () => {
			await db.execute(sql`update pedido_titular set canal = 'WHATSAPP' where id = ${pedidoId}`)
		})
		expect(error).toBeDefined()
	})
})

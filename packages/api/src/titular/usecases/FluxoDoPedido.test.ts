import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { MockLeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, truncar } from '@test/support'
import { CanalPedido, EstadoPedido, MeioConfirmacao, TipoEventoPedido, TipoPedido } from '@titular/enums'
import { MockPedidoDoTitularRepository } from '@titular/repositories'
import {
	ComentarPedido,
	ConfirmarIdentidade,
	IniciarAnalise,
	PausarPedido,
	RegistrarPedido,
	RetomarPedido,
} from './index'

const ADMIN = '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59'
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const corretor = {
	usuario: { id: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f', email: 'corretor@dw.com', papel: Papel.CORRETOR },
}
const DESCRICAO = 'Ana pediu por WhatsApp para corrigir o e-mail cadastrado'
const DIA = 24 * 60 * 60 * 1000

const codigo = (erro: unknown) => (erro as BaseError<string>).code

describe('titular · fluxo do pedido', () => {
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let clienteId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento de auditoria vai ao Postgres pela transação do `Handler`.
		await truncar(['evento_auditoria'])
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		const cliente = Cliente.create({ cpf: '52998224725' })
		await clientes.save(cliente)
		clienteId = cliente.id.value
	})

	const registrar = (ctx: object = admin, recebidoEm?: Date) =>
		new RegistrarPedido(pedidos, clientes, new MockLeadRepository(clientes)).execute(
			{ clienteId, tipo: TipoPedido.CORRECAO, canal: CanalPedido.WHATSAPP, descricao: DESCRICAO, recebidoEm },
			ctx,
		)

	const historico = async (id: string) => (await pedidos.eventos(id)).map(e => e.tipo)

	it('registra o pedido com prazo de 15 dias e deixa rastro sem a descrição', async () => {
		const recebidoEm = new Date(Date.now() - DIA)
		const { pedidoId, venceEm } = await registrar(admin, recebidoEm)

		expect(venceEm.getTime()).toBe(recebidoEm.getTime() + 15 * DIA)
		expect(await historico(pedidoId)).toEqual([TipoEventoPedido.RECEBIDO])

		const [evento] = await eventosDe('registrar_pedido_titular')
		expect(evento?.entidadeId).toBe(pedidoId)
		expect(evento?.clienteId).toBe(clienteId)
		expect(evento?.dados).toEqual({ tipo: TipoPedido.CORRECAO, canal: CanalPedido.WHATSAPP })
		expect(JSON.stringify(evento?.dados)).not.toContain('WhatsApp para corrigir')
	})

	it('recusa titular que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			new RegistrarPedido(pedidos, clientes, new MockLeadRepository(clientes)).execute(
				{
					clienteId: '0b7e3f52-6a1d-4c89-9e24-7f3a8d5c1b60',
					tipo: TipoPedido.COPIA,
					canal: CanalPedido.EMAIL,
					descricao: 'cópia',
				},
				admin,
			),
		)
		expect(codigo(error)).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('só quem atende o titular registra', async () => {
		const { error } = await tryCatchAsync(() => registrar(corretor))
		expect(codigo(error)).toBe('NAO_AUTORIZADO')
	})

	it('anda de recebido até em análise, com pausa e comentário no histórico', async () => {
		const { pedidoId: id } = await registrar()

		const confirmado = await new ConfirmarIdentidade(pedidos).execute(
			{ id, meio: MeioConfirmacao.CONTATO_CADASTRADO },
			admin,
		)
		expect(confirmado.estado).toBe(EstadoPedido.IDENTIDADE_CONFIRMADA)

		await new PausarPedido(pedidos).execute({ id, texto: 'esperando o novo e-mail' }, admin)
		const retomado = await new RetomarPedido(pedidos).execute({ id }, admin)
		expect(retomado.estado).toBe(EstadoPedido.IDENTIDADE_CONFIRMADA)

		const emAnalise = await new IniciarAnalise(pedidos).execute({ id }, admin)
		expect(emAnalise.estado).toBe(EstadoPedido.EM_ANALISE)

		await new ComentarPedido(pedidos).execute({ id, texto: 'titular mandou o e-mail novo' }, admin)

		expect(await historico(id)).toEqual([
			TipoEventoPedido.RECEBIDO,
			TipoEventoPedido.IDENTIDADE_CONFIRMADA,
			TipoEventoPedido.PAUSADO,
			TipoEventoPedido.RETOMADO,
			TipoEventoPedido.ANALISE_INICIADA,
			TipoEventoPedido.COMENTARIO,
		])
		expect((await eventosDe('confirmar_identidade_do_titular'))[0]?.dados).toEqual({
			meio: MeioConfirmacao.CONTATO_CADASTRADO,
		})
		const [pausa] = await eventosDe('pausar_pedido_titular')
		const [comentario] = await eventosDe('comentar_pedido_titular')
		expect(pausa?.dados).toEqual({})
		expect(comentario?.dados).toEqual({})
		expect(await eventosDe('retomar_pedido_titular')).toHaveLength(1)
		expect(await eventosDe('iniciar_analise_do_pedido')).toHaveLength(1)
	})

	it('transição fora de ordem é recusada e não deixa rastro', async () => {
		const { pedidoId: id } = await registrar()
		const { error } = await tryCatchAsync(() => new IniciarAnalise(pedidos).execute({ id }, admin))

		expect(codigo(error)).toBe('PEDIDO_EM_ESTADO_INVALIDO')
		expect(await eventosDe('iniciar_analise_do_pedido')).toEqual([])
	})

	it('pedido que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			new RetomarPedido(pedidos).execute({ id: '0b7e3f52-6a1d-4c89-9e24-7f3a8d5c1b60' }, admin),
		)
		expect(codigo(error)).toBe('PEDIDO_NAO_ENCONTRADO')
	})
})

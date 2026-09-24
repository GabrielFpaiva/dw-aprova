import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	TABELAS,
	TestBed,
	type TestMode,
} from '@test/support'
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, MeioConfirmacao, TipoEventoPedido, TipoPedido } from '@titular/enums'
import { INSTANCE_REGISTRY } from '@titular/registry'
import { PedidoDoTitularRepository } from './PedidoDoTitularRepository'

const AGORA = new Date('2026-09-11T12:00:00Z')

const novo = () =>
	PedidoDoTitular.registrar(
		{
			clienteId: CLIENTE_ID,
			tipo: TipoPedido.CORRECAO,
			canal: CanalPedido.WHATSAPP,
			descricao: 'quer corrigir o e-mail',
			recebidoEm: new Date('2026-09-10T12:00:00Z'),
			registradoPor: CORRETOR_ID,
		},
		AGORA,
	)

for (const modo of ['mock', 'integration'] as TestMode[]) {
	describe(`PedidoDoTitularRepository · ${modo}`, () => {
		let testBed: TestBed
		let repository: PedidoDoTitularRepository

		beforeAll(async () => {
			testBed = await TestBed.create(modo, { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		})

		beforeEach(async () => {
			await testBed.reset()
			/** O mock guarda estado entre testes; uma instância nova por teste. */
			testBed.container.clearInstances()
			repository = testBed.resolve(PedidoDoTitularRepository)
			if (modo !== 'mock') {
				await semearCorretores()
				await semearCliente()
			}
		})

		afterAll(async () => {
			await testBed.reset()
			await testBed.destroy()
		})

		it('grava e relê o pedido com todos os campos', async () => {
			const pedido = novo()
			pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, CORRETOR_ID, AGORA)
			pedido.pausar('mandar documento', CORRETOR_ID, AGORA)
			await repository.save(pedido)

			const lido = await repository.findById(pedido.id.value)
			expect(lido?.props()).toEqual(pedido.props())
		})

		it('insere cada evento uma vez, na ordem em que aconteceu', async () => {
			const pedido = novo()
			await repository.save(pedido)
			pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, CORRETOR_ID, AGORA)
			pedido.iniciarAnalise(CORRETOR_ID, AGORA)
			pedido.registrarCorrecao(['email'], CORRETOR_ID, AGORA)
			pedido.registrarAviso([{ id: CORRETOR_ID, papel: 'CORRETOR' }], CORRETOR_ID, AGORA)
			await repository.save(pedido)
			await repository.save(pedido)

			const eventos = await repository.eventos(pedido.id.value)
			expect(eventos.map(e => e.tipo)).toEqual([
				TipoEventoPedido.RECEBIDO,
				TipoEventoPedido.IDENTIDADE_CONFIRMADA,
				TipoEventoPedido.ANALISE_INICIADA,
				TipoEventoPedido.DADOS_CORRIGIDOS,
				TipoEventoPedido.AVISO_ENVIADO,
			])
			expect(eventos[3]?.dados).toEqual({ campos: ['email'] })
		})

		it('não acha o que não existe', async () => {
			expect(await repository.findById('0b7e3f52-6a1d-4c89-9e24-7f3a8d5c1b60')).toBeNull()
		})
	})
}

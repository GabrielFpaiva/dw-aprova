import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { notificacao } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, CORRESPONDENTE_ID, eventosDe, semearEquipeCompleta, TABELAS, truncar } from '@test/support'
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, MeioConfirmacao, TipoEventoPedido, TipoPedido } from '@titular/enums'
import { MockPedidoDoTitularRepository } from '@titular/repositories'
import { CorrigirDados } from './CorrigirDados'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }
const codigo = (erro: unknown) => (erro as BaseError<string>).code

describe('titular · CorrigirDados', () => {
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let negociacoes: MockNegociacaoRepository
	let cliente: Cliente

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		negociacoes = new MockNegociacaoRepository()
		cliente = Cliente.restore({
			id: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
			cpf: '52998224725',
			nome: 'Ana Paula',
			email: 'ana@dw.com',
			telefone: '83999990000',
			corretorId: null,
		})
		await clientes.save(cliente)
	})

	const pedidoEmAnalise = async (tipo = TipoPedido.CORRECAO) => {
		const pedido = PedidoDoTitular.registrar({
			clienteId: cliente.id.value,
			tipo,
			canal: CanalPedido.WHATSAPP,
			descricao: 'corrigir o e-mail',
			recebidoEm: new Date(),
			registradoPor: ADMIN_ID,
		})
		pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN_ID)
		pedido.iniciarAnalise(ADMIN_ID)
		await pedidos.save(pedido)
		return pedido.id.value
	}

	const negociar = async (correspondenteId: string | null) => {
		const negociacao = Negociacao.criar({
			clienteId: cliente.id.value,
			unidadeId: '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03',
			corretorId: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f',
			interesseId: '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d',
			correspondenteId,
		})
		await negociacoes.save(negociacao)
		return negociacao
	}

	const corrigir = (id: string, dados: Record<string, string>) =>
		new CorrigirDados(pedidos, clientes, negociacoes).execute({ id, ...dados }, admin)

	it('corrige o cadastro e registra só os nomes dos campos', async () => {
		const id = await pedidoEmAnalise()
		const saida = await corrigir(id, { email: ' Ana.Paula@DW.com ', endereco: 'Rua das Trincheiras, 100' })

		expect(saida).toEqual({ campos: ['email', 'endereco'], correspondenteAvisado: false })
		const lido = await clientes.findById(cliente.id.value)
		expect(lido?.email).toBe('ana.paula@dw.com')
		expect(lido?.endereco).toBe('Rua das Trincheiras, 100')

		const eventos = await pedidos.eventos(id)
		expect(eventos.map(e => e.tipo).at(-1)).toBe(TipoEventoPedido.DADOS_CORRIGIDOS)
		const tudo = JSON.stringify([eventos, await eventosDe('corrigir_dados_do_titular')])
		expect(tudo).not.toContain('ana.paula@dw.com')
		expect(tudo).not.toContain('ana@dw.com')
		expect(tudo).not.toContain('Trincheiras')
	})

	it('com processo ativo e correspondente, avisa e registra o aviso', async () => {
		await negociar(CORRESPONDENTE_ID)
		const id = await pedidoEmAnalise()
		const saida = await corrigir(id, { telefone: '(83) 98888-7777' })

		expect(saida.correspondenteAvisado).toBe(true)
		const ultimo = (await pedidos.eventos(id)).at(-1)
		expect(ultimo?.tipo).toBe(TipoEventoPedido.AVISO_ENVIADO)
		expect(ultimo?.dados).toEqual({ destinatarioId: CORRESPONDENTE_ID })

		const avisos = await db.select().from(notificacao)
		expect(avisos.map(a => [a.destinatarioId, a.tipo])).toEqual([[CORRESPONDENTE_ID, 'AVISO_LGPD']])
	})

	it('negociação cancelada não avisa ninguém', async () => {
		const negociacao = await negociar(CORRESPONDENTE_ID)
		negociacao.cancelar('desistiu')
		await negociacoes.save(negociacao)
		const id = await pedidoEmAnalise()

		expect((await corrigir(id, { nome: 'Ana Paula Santos' })).correspondenteAvisado).toBe(false)
		expect(await db.select().from(notificacao)).toEqual([])
	})

	it('nada mudou é erro, e não deixa rastro', async () => {
		const id = await pedidoEmAnalise()
		const { error } = await tryCatchAsync(() => corrigir(id, { email: 'ana@dw.com' }))

		expect(codigo(error)).toBe('CORRECAO_SEM_CAMPOS')
		expect(await eventosDe('corrigir_dados_do_titular')).toEqual([])
	})

	it('pedido de outro tipo não corrige', async () => {
		const id = await pedidoEmAnalise(TipoPedido.COPIA)
		const { error } = await tryCatchAsync(() => corrigir(id, { nome: 'Outra Pessoa' }))
		expect(codigo(error)).toBe('CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO')
		expect((await clientes.findById(cliente.id.value))?.nome).toBe('Ana Paula')
	})
})

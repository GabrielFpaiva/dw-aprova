import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { SessaoDoApp } from '@identificacao/entities'
import { MockSessaoRepository } from '@identificacao/repositories'
import { Lead } from '@lead/entities'
import { MockLeadRepository } from '@lead/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { notificacao, preAnalise } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearCliente,
	semearEquipeCompleta,
	TABELAS,
	truncar,
} from '@test/support'
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, MeioConfirmacao, TipoEventoPedido, TipoPedido } from '@titular/enums'
import { MockPedidoDoTitularRepository } from '@titular/repositories'
import { CorrigirDados } from './CorrigirDados'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const codigo = (erro: unknown) => (erro as BaseError<string>).code

describe('titular · CorrigirDados', () => {
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let negociacoes: MockNegociacaoRepository
	let leads: MockLeadRepository
	let sessoes: MockSessaoRepository
	let cliente: Cliente

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		negociacoes = new MockNegociacaoRepository()
		leads = new MockLeadRepository(clientes)
		sessoes = new MockSessaoRepository()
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
			corretorId: CORRETOR_ID,
			interesseId: '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d',
			correspondenteId,
		})
		await negociacoes.save(negociacao)
		return negociacao
	}

	const corrigir = (id: string, dados: Record<string, string>) =>
		new CorrigirDados(pedidos, clientes, negociacoes, leads, sessoes).execute({ id, ...dados }, admin)

	it('corrigir o e-mail derruba as sessões do app; corrigir só o telefone não', async () => {
		await sessoes.save(SessaoDoApp.abrir(cliente.id.value, new Date()).sessao)
		await corrigir(await pedidoEmAnalise(), { telefone: '83988887777' })
		// a sessão segue viva: revogar agora ainda acha uma
		await sessoes.save(SessaoDoApp.abrir(cliente.id.value, new Date()).sessao)
		await corrigir(await pedidoEmAnalise(), { email: 'nova@dw.com' })
		// as duas caíram na correção do e-mail: nada sobrou para revogar
		expect(await sessoes.revogarDoCliente(cliente.id.value, new Date())).toBe(0)
	})

	it('corrige o cadastro e registra só os nomes dos campos', async () => {
		const id = await pedidoEmAnalise()
		const saida = await corrigir(id, { email: ' Ana.Paula@DW.com ', endereco: 'Rua das Trincheiras, 100' })

		expect(saida).toEqual({ campos: ['email', 'endereco'], avisados: [] })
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

	it('com processo ativo, avisa o correspondente e o corretor e registra quem foi avisado', async () => {
		await negociar(CORRESPONDENTE_ID)
		const id = await pedidoEmAnalise()
		const saida = await corrigir(id, { telefone: '(83) 98888-7777' })

		expect(saida.avisados).toEqual([Papel.CORRESPONDENTE, Papel.CORRETOR])
		const ultimo = (await pedidos.eventos(id)).at(-1)
		expect(ultimo?.tipo).toBe(TipoEventoPedido.AVISO_ENVIADO)
		expect(ultimo?.dados).toEqual({
			avisados: [
				{ id: CORRESPONDENTE_ID, papel: Papel.CORRESPONDENTE },
				{ id: CORRETOR_ID, papel: Papel.CORRETOR },
			],
		})

		const avisos = await db.select().from(notificacao).orderBy(notificacao.destinatarioId)
		expect(avisos.map(a => [a.destinatarioId, a.tipo]).sort()).toEqual(
			[
				[CORRESPONDENTE_ID, 'AVISO_LGPD'],
				[CORRETOR_ID, 'AVISO_LGPD'],
			].sort(),
		)
	})

	it('negociação cancelada não avisa ninguém', async () => {
		const negociacao = await negociar(CORRESPONDENTE_ID)
		negociacao.cancelar('desistiu', 30)
		await negociacoes.save(negociacao)
		const id = await pedidoEmAnalise()

		expect((await corrigir(id, { nome: 'Ana Paula Santos' })).avisados).toEqual([])
		expect(await db.select().from(notificacao)).toEqual([])
		expect((await pedidos.eventos(id)).map(e => e.tipo)).not.toContain(TipoEventoPedido.AVISO_ENVIADO)
	})

	/** Task 106.5, E-12: quem analisa os documentos do onboarding também atualiza no banco o que já mandou. */
	describe('a pré-análise do cliente (task 106.5)', () => {
		const comPreAnalise = async (encerradaEm: Date | null = null) => {
			await semearCliente(cliente.id.value)
			await db.insert(preAnalise).values({
				id: randomUUID(),
				clienteId: cliente.id.value,
				correspondenteId: CORRESPONDENTE_ID,
				abertaEm: new Date(Date.now() - 60_000),
				encerradaEm,
			})
		}

		it('sem negociação, avisa o correspondente da pré-análise aberta', async () => {
			await comPreAnalise()
			const id = await pedidoEmAnalise()

			expect((await corrigir(id, { telefone: '(83) 98888-7777' })).avisados).toEqual([Papel.CORRESPONDENTE])
			const avisos = await db.select().from(notificacao)
			expect(avisos.map(a => [a.destinatarioId, a.tipo])).toEqual([[CORRESPONDENTE_ID, 'AVISO_LGPD']])
		})

		it('a negociação sem correspondente avisa o corretor dela e o correspondente da pré-análise', async () => {
			await comPreAnalise()
			await negociar(null)
			const id = await pedidoEmAnalise()

			expect((await corrigir(id, { nome: 'Ana Paula Santos' })).avisados).toEqual([
				Papel.CORRESPONDENTE,
				Papel.CORRETOR,
			])
		})

		it('a pré-análise encerrada não avisa', async () => {
			await comPreAnalise(new Date())
			const id = await pedidoEmAnalise()

			expect((await corrigir(id, { nome: 'Ana Paula Santos' })).avisados).toEqual([])
		})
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

	/**
	 * Review da #194: o cliente vinculado a um lead da página de captura (task 75) tem, no lead, o nome e o
	 * WhatsApp que deixou lá, e a cópia dos dados os mostra. A correção os alcança; o aviso "atualize no banco"
	 * sai só pelo que mudou no cadastro, que é o que pode ter ido à Caixa.
	 */
	describe('o cliente vinculado a um lead da captura', () => {
		const vinculado = async () => {
			const lead = Lead.capturar({ nome: 'Ana da Captura', telefone: '83999990000' })
			lead.vincularAoCliente(cliente.id.value)
			await leads.save(lead)
		}
		const copia = async () => {
			const lead = await leads.findByClienteId(cliente.id.value)
			return { nome: lead?.nome, telefone: lead?.telefone }
		}

		it('a correção do nome e do telefone alcança a cópia deixada na captura', async () => {
			await vinculado()
			const id = await pedidoEmAnalise()

			expect(await corrigir(id, { nome: 'Ana Paula Santos', telefone: '83988887777' })).toEqual({
				campos: ['nome', 'telefone'],
				avisados: [],
			})
			expect((await clientes.findById(cliente.id.value))?.nome).toBe('Ana Paula Santos')
			expect(await copia()).toEqual({ nome: 'Ana Paula Santos', telefone: '83988887777' })
		})

		it('só a cópia muda: corrige, e ninguém é avisado para atualizar no banco', async () => {
			await negociar(CORRESPONDENTE_ID)
			await vinculado()
			const id = await pedidoEmAnalise()

			expect(await corrigir(id, { nome: 'Ana Paula' })).toEqual({ campos: ['nome'], avisados: [] })
			expect((await copia())?.nome).toBe('Ana Paula')
			expect(await db.select().from(notificacao)).toEqual([])
			expect((await pedidos.eventos(id)).map(e => e.tipo)).not.toContain(TipoEventoPedido.AVISO_ENVIADO)
		})

		it('o cadastro e a cópia mudando: o aviso diz só o que mudou no cadastro', async () => {
			await negociar(CORRESPONDENTE_ID)
			await vinculado()
			const id = await pedidoEmAnalise()

			expect(await corrigir(id, { nome: 'Ana Paula', email: 'ana.paula@dw.com' })).toEqual({
				campos: ['nome', 'email'],
				avisados: [Papel.CORRESPONDENTE, Papel.CORRETOR],
			})
			const avisos = await db.select().from(notificacao)
			expect(avisos).toHaveLength(2)
			for (const aviso of avisos) expect(aviso.descricao).toContain(': e-mail corrigidos a pedido')
		})

		it('o lead que não veio da captura não ganha cópia', async () => {
			await leads.save(Lead.create({ clienteId: cliente.id.value }))
			const id = await pedidoEmAnalise()

			await corrigir(id, { nome: 'Ana Paula Santos' })
			expect(await copia()).toEqual({ nome: null, telefone: null })
		})
	})
})

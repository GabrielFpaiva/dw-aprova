import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockConversaRepository } from '@atendimento/repositories'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { MockSessaoRepository } from '@identificacao/repositories'
import { Lead } from '@lead/entities'
import { MockLeadRepository } from '@lead/repositories'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, semearEquipeCompleta, TABELAS, truncar } from '@test/support'
import { CanalPedido, CanalResposta, EnvioResposta, MeioConfirmacao, TipoPedido } from '@titular/enums'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import { MockPedidoDoTitularRepository } from '@titular/repositories'
import { ConfirmarIdentidade, CorrigirDados, IniciarAnalise, RegistrarPedido } from './index'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const codigo = (erro: unknown) => (erro as BaseError<string>).code

/**
 * O lead da página de captura como titular (task 75): tem nome e WhatsApp, sem CPF nem cliente, e os fluxos
 * do titular (registrar, corrigir, responder) o alcançam. Repositórios Mock; a auditoria vai ao Postgres.
 */
describe('titular · o lead da captura como titular (task 75)', () => {
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let leads: MockLeadRepository
	let capturado: Lead

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		leads = new MockLeadRepository(clientes)
		capturado = Lead.capturar({ nome: 'Maria da Captura', telefone: '83998765432' })
		await leads.save(capturado)
	})

	const registrar = (dados: { leadId?: string; clienteId?: string }, tipo = TipoPedido.CORRECAO) =>
		new RegistrarPedido(pedidos, clientes, leads).execute(
			{ ...dados, tipo, canal: CanalPedido.WHATSAPP, descricao: 'pediu pelo WhatsApp' },
			admin,
		)

	const emAnalise = async (tipo = TipoPedido.CORRECAO) => {
		const { pedidoId } = await registrar({ leadId: capturado.id.value }, tipo)
		await new ConfirmarIdentidade(pedidos).execute(
			{ id: pedidoId, meio: MeioConfirmacao.CONTATO_CADASTRADO },
			admin,
		)
		await new IniciarAnalise(pedidos).execute({ id: pedidoId }, admin)
		return pedidoId
	}

	const corrigir = (id: string, dados: Record<string, string>) =>
		new CorrigirDados(
			pedidos,
			clientes,
			new MockNegociacaoRepository(),
			leads,
			new MockSessaoRepository(),
		).execute({ id, ...dados }, admin)

	describe('RegistrarPedido', () => {
		it('registra o pedido do lead sem cliente, e o evento não tem cliente', async () => {
			const { pedidoId } = await registrar({ leadId: capturado.id.value }, TipoPedido.ELIMINACAO)

			const pedido = await pedidos.findById(pedidoId)
			expect(pedido?.leadId?.value).toBe(capturado.id.value)
			expect(pedido?.clienteId).toBeNull()
			const [evento] = await eventosDe('registrar_pedido_titular')
			expect(evento).toMatchObject({
				entidadeId: pedidoId,
				clienteId: null,
				dados: { tipo: TipoPedido.ELIMINACAO, canal: CanalPedido.WHATSAPP, leadId: capturado.id.value },
			})
		})

		it('o lead que ganhou cliente (a busca estava velha): o pedido vai ao cliente', async () => {
			const cliente = Cliente.create({ cpf: '52998224725' })
			await clientes.save(cliente)
			capturado.vincularAoCliente(cliente.id.value)
			await leads.vincular(capturado)

			const { pedidoId } = await registrar({ leadId: capturado.id.value })

			const pedido = await pedidos.findById(pedidoId)
			expect(pedido?.clienteId?.value).toBe(cliente.id.value)
			expect(pedido?.leadId).toBeNull()
		})

		it('lead que não existe é LEAD_NAO_ENCONTRADO; os dois titulares juntos não entram', async () => {
			const { error } = await tryCatchAsync(() =>
				registrar({ leadId: '0b7e3f52-6a1d-4c89-9e24-7f3a8d5c1b60' }),
			)
			expect(codigo(error)).toBe('LEAD_NAO_ENCONTRADO')

			const { error: dois } = await tryCatchAsync(() =>
				registrar({ leadId: capturado.id.value, clienteId: capturado.id.value }),
			)
			expect(dois).toBeTruthy()
			expect(await pedidos.passarDoLeadAoCliente(capturado.id.value, capturado.id.value)).toEqual([])
		})
	})

	describe('CorrigirDados', () => {
		it('corrige o nome e o WhatsApp que a pessoa deixou na captura', async () => {
			const id = await emAnalise()

			expect(await corrigir(id, { nome: 'Maria da Silva', telefone: '83912345678' })).toEqual({
				campos: ['nome', 'telefone'],
				avisados: [],
			})

			const lead = await leads.findByIdNoEscopo(capturado.id.value)
			expect(lead?.nome).toBe('Maria da Silva')
			expect(lead?.telefone).toBe('83912345678')
			const [evento] = await eventosDe('corrigir_dados_do_titular')
			expect(evento?.dados).toEqual({ campos: ['nome', 'telefone'], avisados: [] })
		})

		it('e-mail e endereço não existem no lead da captura: recusa sem gravar nada', async () => {
			const id = await emAnalise()

			const { error } = await tryCatchAsync(() => corrigir(id, { nome: 'Outra', email: 'maria@dw.com' }))
			expect(codigo(error)).toBe('CAMPO_FORA_DO_LEAD')
			expect((await leads.findByIdNoEscopo(capturado.id.value))?.nome).toBe('Maria da Captura')
		})

		it('o WhatsApp de outro lead da captura é TELEFONE_DE_OUTRO_LEAD', async () => {
			await leads.save(Lead.capturar({ nome: 'Outra pessoa', telefone: '83911112222' }))
			const id = await emAnalise()

			const { error } = await tryCatchAsync(() => corrigir(id, { telefone: '83911112222' }))
			expect(codigo(error)).toBe('TELEFONE_DE_OUTRO_LEAD')
		})

		it('nada mudou é CORRECAO_SEM_CAMPOS', async () => {
			const id = await emAnalise()
			const { error } = await tryCatchAsync(() => corrigir(id, { nome: 'Maria da Captura' }))
			expect(codigo(error)).toBe('CORRECAO_SEM_CAMPOS')
		})
	})

	it('a resposta ao lead sai pelo canal informado: ele não tem e-mail', async () => {
		const { ResponderPedido } = await import('./ResponderPedido')
		const id = await emAnalise(TipoPedido.ELIMINACAO)
		const responder = (canal?: CanalResposta) =>
			new ResponderPedido(
				pedidos,
				clientes,
				// biome-ignore lint/suspicious/noExplicitAny: a resposta sem e-mail não chega a enviar nem a montar cópia
				{} as any,
				// biome-ignore lint/suspicious/noExplicitAny: idem
				{} as any,
				// biome-ignore lint/suspicious/noExplicitAny: idem
				{} as any,
				// biome-ignore lint/suspicious/noExplicitAny: idem
				{} as any,
				// biome-ignore lint/suspicious/noExplicitAny: idem
				{} as any,
				// biome-ignore lint/suspicious/noExplicitAny: idem
				{} as any,
				new MockConversaRepository(),
				leads,
			).execute({ id, texto: 'Apagamos o seu contato.', ...(canal ? { canal } : {}) }, admin)

		const { error } = await tryCatchAsync(() => responder())
		expect(codigo(error)).toBe('RESPOSTA_SEM_CANAL')

		expect(await responder(CanalResposta.WHATSAPP)).toMatchObject({ respostaEmail: EnvioResposta.SEM_EMAIL })
	})
})

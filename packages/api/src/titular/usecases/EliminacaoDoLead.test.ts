import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { DrizzleConversaRepository } from '@atendimento/repositories'
import { DrizzleClienteRepository } from '@cliente/repositories'
import { DrizzleLeadRepository } from '@lead/repositories'
import { db } from '@shared/db/drizzle'
import { conversa, lead, mensagem, pedidoTitular } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	criarCliente,
	criarLead,
	criarLeadDaCaptura,
	criarPedidoTitular,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	truncar,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { CanalResposta, MeioConfirmacao, MotivoRecusa } from '@titular/enums'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import { DrizzlePedidoDoTitularRepository } from '@titular/repositories'
import { eq } from 'drizzle-orm'
import { ConfirmarIdentidade, IniciarAnalise, RecusarPedido, ResponderPedido } from './index'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const pedidos = new DrizzlePedidoDoTitularRepository()
const clientes = new DrizzleClienteRepository()

/** A resposta ao lead sai pelo canal: não chega a mandar e-mail nem a montar cópia. */
const responder = (id: string, repositorio = pedidos) =>
	new ResponderPedido(
		repositorio,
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
		new DrizzleConversaRepository(),
		new DrizzleLeadRepository(),
	).execute({ id, texto: 'Apagamos os seus dados.', canal: CanalResposta.WHATSAPP }, admin)

async function emAnalise(
	titular: { clienteId: string | null; leadId?: string },
	tipo = 'ELIMINACAO' as const,
) {
	const { id } = await criarPedidoTitular({ ...titular, tipo, registradoPor: ADMIN_ID })
	await new ConfirmarIdentidade(pedidos).execute({ id, meio: MeioConfirmacao.CONTATO_CADASTRADO }, admin)
	await new IniciarAnalise(pedidos).execute({ id }, admin)
	return id
}

async function conversaDo(leadId: string) {
	const id = randomUUID()
	await db
		.insert(conversa)
		.values({ id, canal: 'INSTAGRAM', contato: randomUUID(), estado: 'ENTREGUE', leadId })
	await db
		.insert(mensagem)
		.values({ id: randomUUID(), conversaId: id, autor: 'PESSOA', texto: 'oi', em: new Date() })
	return id
}

const existe = async (id: string) => (await db.select().from(lead).where(eq(lead.id, id))).length === 1

describe('titular · a eliminação aceita apaga o lead sem cliente (D-35, item 7)', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})

	it('responder a eliminação apaga o lead e a conversa dele; o pedido fica respondido, sem titular', async () => {
		const l = await criarLeadDaCaptura()
		await conversaDo(l.id)
		const id = await emAnalise({ clienteId: null, leadId: l.id })

		expect(await responder(id)).toMatchObject({ estado: 'RESPONDIDO', respostaEmail: 'SEM_EMAIL' })

		expect(await existe(l.id)).toBe(false)
		expect(await db.select().from(conversa)).toEqual([])
		const [ficou] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, id))
		expect(ficou).toMatchObject({ estado: 'RESPONDIDO', clienteId: null, leadId: null })
		expect(ficou?.titularApagadoEm).toBeInstanceOf(Date)
		// o histórico do pedido, com a resposta, continua legível
		expect((await pedidos.eventos(id)).at(-1)?.texto).toBe('Apagamos os seus dados.')
		const [auditado] = await eventosDe('responder_pedido_titular')
		expect(auditado?.dados).toEqual({
			tipo: 'ELIMINACAO',
			email: 'SEM_EMAIL',
			leadApagado: true,
			respondidosJunto: 0,
			conversasApagadas: 1,
		})
	})

	it('a outra eliminação aberta do mesmo lead é respondida junto, com o mesmo texto, evento e auditoria próprios, sem e-mail (P1 da #421)', async () => {
		const l = await criarLeadDaCaptura()
		const id = await emAnalise({ clienteId: null, leadId: l.id })
		// a outra veio pelo Direct e ainda não teve a identidade conferida; a terceira estava pausada
		const { id: recebida } = await criarPedidoTitular({
			clienteId: null,
			leadId: l.id,
			registradoPor: ADMIN_ID,
			tipo: 'ELIMINACAO',
		})
		const { id: pausada } = await criarPedidoTitular({
			clienteId: null,
			leadId: l.id,
			registradoPor: ADMIN_ID,
			tipo: 'ELIMINACAO',
			estado: 'AGUARDANDO_TITULAR',
			pausadoEm: new Date(),
			estadoAntesDaPausa: 'RECEBIDO',
		})

		expect(await responder(id)).toMatchObject({ estado: 'RESPONDIDO', respostaEmail: 'SEM_EMAIL' })

		expect(await existe(l.id)).toBe(false)
		const lidos = await db.select().from(pedidoTitular)
		expect(lidos).toHaveLength(3)
		for (const p of lidos)
			expect(p).toMatchObject({
				estado: 'RESPONDIDO',
				respostaEmail: 'SEM_EMAIL',
				respostaCanal: 'WHATSAPP',
				meioConfirmacao: 'CONTATO_CADASTRADO',
				pausadoEm: null,
				leadId: null,
			})
		for (const outro of [recebida, pausada]) {
			const respondido = (await pedidos.eventos(outro)).find(e => e.tipo === 'RESPONDIDO')
			expect(respondido).toMatchObject({ texto: 'Apagamos os seus dados.', dados: { junto: id } })
		}
		const auditados = await eventosDe('responder_pedido_titular')
		expect(Object.fromEntries(auditados.map(e => [e.entidadeId, e.dados]))).toEqual({
			[id]: {
				tipo: 'ELIMINACAO',
				email: 'SEM_EMAIL',
				leadApagado: true,
				respondidosJunto: 2,
				conversasApagadas: 0,
			},
			[recebida]: { tipo: 'ELIMINACAO', email: 'SEM_EMAIL', junto: id },
			[pausada]: { tipo: 'ELIMINACAO', email: 'SEM_EMAIL', junto: id },
		})
	})

	it('duas respostas ao mesmo tempo, uma em cada eliminação do lead: uma encerra as duas, a outra ouve que o pedido mudou', async () => {
		/** Segura cada pedido travado por um tempo: as duas respostas chegam a ter o seu antes de pedir o da outra. */
		class Demorado extends DrizzlePedidoDoTitularRepository {
			override async findByIdForUpdate(
				...args: Parameters<DrizzlePedidoDoTitularRepository['findByIdForUpdate']>
			) {
				const travado = await super.findByIdForUpdate(...args)
				await new Promise(resolve => setTimeout(resolve, 200))
				return travado
			}
		}
		const l = await criarLeadDaCaptura()
		const ids = [
			await emAnalise({ clienteId: null, leadId: l.id }),
			await emAnalise({ clienteId: null, leadId: l.id }),
		]

		const saidas = await Promise.allSettled(ids.map(id => responder(id, new Demorado())))

		expect(saidas.filter(s => s.status === 'fulfilled')).toHaveLength(1)
		const perdeu = saidas.find(s => s.status === 'rejected') as PromiseRejectedResult
		expect((perdeu.reason as { code?: string }).code).toBe('PEDIDO_EM_ESTADO_INVALIDO')
		expect(await existe(l.id)).toBe(false)
		expect((await db.select().from(pedidoTitular)).map(p => p.estado)).toEqual(['RESPONDIDO', 'RESPONDIDO'])
		expect(await eventosDe('responder_pedido_titular')).toHaveLength(2)
	})

	it('pedido aberto de outro tipo segura: nem a eliminação nem a outra eliminação encerram', async () => {
		const l = await criarLeadDaCaptura()
		const id = await emAnalise({ clienteId: null, leadId: l.id })
		const { id: outraEliminacao } = await criarPedidoTitular({
			clienteId: null,
			leadId: l.id,
			registradoPor: ADMIN_ID,
			tipo: 'ELIMINACAO',
		})
		await criarPedidoTitular({ clienteId: null, leadId: l.id, registradoPor: ADMIN_ID, tipo: 'CORRECAO' })

		expect((await erroDe(responder(id))).code).toBe('OUTRO_PEDIDO_ABERTO')

		expect(await existe(l.id)).toBe(true)
		const [outra] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, outraEliminacao))
		expect(outra).toMatchObject({ estado: 'RECEBIDO', leadId: l.id })
		expect(await eventosDe('responder_pedido_titular')).toEqual([])
	})

	it('com outro pedido dele em aberto, a resposta é recusada e nada muda', async () => {
		const l = await criarLeadDaCaptura()
		const id = await emAnalise({ clienteId: null, leadId: l.id })
		await criarPedidoTitular({ clienteId: null, leadId: l.id, registradoPor: ADMIN_ID, tipo: 'COPIA' })

		expect((await erroDe(responder(id))).code).toBe('OUTRO_PEDIDO_ABERTO')

		expect(await existe(l.id)).toBe(true)
		const [ficou] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, id))
		expect(ficou).toMatchObject({ estado: 'EM_ANALISE', leadId: l.id })
	})

	it('não apaga: a recusa, os outros tipos de pedido e a eliminação de quem tem cliente', async () => {
		const recusado = await criarLeadDaCaptura()
		const idRecusa = await emAnalise({ clienteId: null, leadId: recusado.id })
		await new RecusarPedido(
			pedidos,
			clientes,
			// biome-ignore lint/suspicious/noExplicitAny: a recusa sem e-mail não chega a enviar
			{} as any,
			// biome-ignore lint/suspicious/noExplicitAny: idem
			{} as any,
		).execute(
			{
				id: idRecusa,
				motivo: MotivoRecusa.OBRIGACAO_LEGAL,
				complemento: 'a lei pede',
				texto: 'Precisamos manter.',
				canal: CanalResposta.WHATSAPP,
			},
			admin,
		)
		expect(await existe(recusado.id)).toBe(true)

		const corrigido = await criarLeadDaCaptura()
		await responder(await emAnalise({ clienteId: null, leadId: corrigido.id }, 'CORRECAO' as 'ELIMINACAO'))
		expect(await existe(corrigido.id)).toBe(true)

		const cliente = await criarCliente({ nome: 'Ana', cpf: '52998224725' })
		const doCliente = await criarLead({ clienteId: cliente.id })
		await responder(await emAnalise({ clienteId: cliente.id }))
		expect(await existe(doCliente.id)).toBe(true)
		const auditados = await eventosDe('responder_pedido_titular')
		expect(auditados.map(e => (e.dados as { leadApagado?: boolean }).leadApagado)).toEqual([
			undefined,
			undefined,
		])
	})
})

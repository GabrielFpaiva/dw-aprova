import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
import { INSTANCE_REGISTRY as ATENDIMENTO_REGISTRY } from '@atendimento/registry'
import { ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { conversa as conversaTable, mensagem } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	ADMIN_ID,
	criarCliente,
	criarLead,
	criarLeadDaCaptura,
	criarPedidoTitular,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { CanalResposta, MotivoRecusa } from '@titular/enums'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import { INSTANCE_REGISTRY } from '@titular/registry'
import { RecusarPedido, ResponderPedido } from './index'

const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }

describe('titular · a conversa da Duda na eliminação (entrega 6)', () => {
	let bed: TestBed
	let conversas: ConversaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, LEAD_REGISTRY, ATENDIMENTO_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		conversas = bed.resolve<ConversaRepository>(ConversaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const conversaDo = async (leadId: string | null) => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: `1784-${crypto.randomUUID()}` })
		conversa.qualificar({ nome: 'Carla', telefone: '83998765432' })
		if (leadId) {
			conversa.chamouPessoa(new Date())
			conversa.leadDaPassagem(leadId)
		}
		await conversas.save(conversa)
		await bed
			.resolve<MensagemRepository>(MensagemRepository)
			.registrar(Mensagem.criar({ conversaId: conversa.id.value, autor: AutorMensagem.PESSOA, texto: 'oi' }))
		return conversa.id.value
	}
	const restam = async () => (await db.select().from(conversaTable)).map(c => c.id).sort()
	const emAnalise = async (
		tipo: 'ELIMINACAO' | 'COPIA' | 'COMPARTILHAMENTO',
		titular: { clienteId: string | null; leadId?: string },
	) =>
		(
			await criarPedidoTitular({
				...titular,
				tipo,
				registradoPor: ADMIN_ID,
				estado: 'EM_ANALISE',
				meioConfirmacao: 'CONTATO_CADASTRADO',
			})
		).id
	const responder = (id: string) =>
		bed
			.resolve<ResponderPedido>(ResponderPedido)
			.execute({ id, texto: 'Apagamos os seus dados.', canal: CanalResposta.WHATSAPP }, dono)

	it('responder a eliminação de um lead apaga a conversa dele, com as mensagens, e só a dele', async () => {
		const lead = await criarLeadDaCaptura()
		await conversaDo(lead.id)
		const deOutro = await conversaDo((await criarLeadDaCaptura()).id)
		const semLead = await conversaDo(null)

		await responder(await emAnalise('ELIMINACAO', { clienteId: null, leadId: lead.id }))

		expect(await restam()).toEqual([deOutro, semLead].sort())
		expect(await db.select().from(mensagem)).toHaveLength(2)
		expect((await eventosDe('responder_pedido_titular'))[0]?.dados).toMatchObject({
			tipo: 'ELIMINACAO',
			conversasApagadas: 1,
		})
	})

	it('a do cliente sai pelo lead dele', async () => {
		const cliente = await criarCliente({ cpf: '52998224725' })
		await conversaDo((await criarLead({ clienteId: cliente.id })).id)

		await responder(await emAnalise('ELIMINACAO', { clienteId: cliente.id }))

		expect(await restam()).toEqual([])
	})

	it('o cliente sem conversa: responde igual, e conta zero', async () => {
		const cliente = await criarCliente({ cpf: '52998224725' })
		await responder(await emAnalise('ELIMINACAO', { clienteId: cliente.id }))
		expect((await eventosDe('responder_pedido_titular'))[0]?.dados).toMatchObject({ conversasApagadas: 0 })
	})

	it('recusar a eliminação, ou responder outro tipo de pedido, não apaga', async () => {
		const lead = await criarLeadDaCaptura()
		const id = await conversaDo(lead.id)

		await bed.resolve<RecusarPedido>(RecusarPedido).execute(
			{
				id: await emAnalise('ELIMINACAO', { clienteId: null, leadId: lead.id }),
				motivo: MotivoRecusa.NEGOCIACAO_EM_ANDAMENTO,
				complemento: 'compra em andamento',
				texto: 'Há uma compra em andamento.',
				canal: CanalResposta.WHATSAPP,
			},
			dono,
		)
		await responder(await emAnalise('COMPARTILHAMENTO', { clienteId: null, leadId: lead.id }))

		expect(await restam()).toEqual([id])
	})
})

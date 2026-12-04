import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Conversa } from '@atendimento/entities'
import { Canal, EstadoConversa } from '@atendimento/enums'
import type { QualificacaoProps } from '@atendimento/objects'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { ConversaRepository } from '@atendimento/repositories'
import { EstadoLead, OrigemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { lead } from '@shared/db/drizzle/schema'
import { eventosDe, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { EntregarLead } from './EntregarLead'

const QUALIFICADA: Partial<QualificacaoProps> = {
	rendaCentavos: 280_000,
	carteiraAssinada: true,
	fgts: true,
	restricaoNoNome: false,
	nome: 'Carla Mendes',
	telefone: '83998765432',
	interesse: '2 quartos em Mangabeira',
}

describe('EntregarLead', () => {
	let bed: TestBed
	let usecase: EntregarLead
	let conversas: ConversaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, LEAD_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(EntregarLead)
		conversas = bed.resolve<ConversaRepository>(ConversaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
	})

	afterAll(async () => {
		await bed.destroy()
	})

	const conversaCom = async (
		qualificacao: Partial<QualificacaoProps> = QUALIFICADA,
		anuncio: { anuncioId?: string; anuncioTitulo?: string } = {},
	) => {
		const conversa = Conversa.abrir({
			canal: Canal.INSTAGRAM,
			contato: `1784-${crypto.randomUUID()}`,
			...anuncio,
		})
		conversa.qualificar(qualificacao)
		await conversas.save(conversa)
		return conversa.id.value
	}
	const entregar = (conversaId: string) => db.transaction(tx => usecase.execute({ conversaId }, { tx }))
	const leads = () => db.select().from(lead)

	it('cria o lead NOVO na fila, de origem INSTAGRAM, com o anúncio e o resumo, e a conversa vai a ENTREGUE', async () => {
		const conversaId = await conversaCom(QUALIFICADA, { anuncioId: '120210', anuncioTitulo: 'Mangabeira' })

		const { leadId, novo } = await entregar(conversaId)

		const [criado] = await leads()
		expect(novo).toBe(true)
		expect(criado).toMatchObject({
			id: leadId,
			estado: EstadoLead.NOVO,
			clienteId: null,
			nome: 'Carla Mendes',
			telefone: '83998765432',
			origem: OrigemDoLead.INSTAGRAM,
			anuncio: '120210 · Mangabeira',
			campanha: null,
		})
		expect(criado?.observacao).toContain('Renda R$ 2.800')
		const conversa = await conversas.findById(conversaId)
		expect([conversa?.estado, conversa?.leadId]).toEqual([EstadoConversa.ENTREGUE, leadId])
		const [evento] = await eventosDe('entregar_lead')
		expect(evento?.dados).toEqual({ novo: true })
		expect(JSON.stringify(evento)).not.toContain('Carla')
	})

	it('renda acima do teto vira lead com o aviso no resumo (D-18)', async () => {
		await entregar(await conversaCom({ ...QUALIFICADA, rendaCentavos: 1_500_000 }))
		expect((await leads())[0]?.observacao).toContain('acima do MCMV')
	})

	it('o anúncio longo é cortado no tamanho da coluna', async () => {
		await entregar(
			await conversaCom(QUALIFICADA, { anuncioId: '1'.repeat(30), anuncioTitulo: 'x'.repeat(200) }),
		)
		expect((await leads())[0]?.anuncio).toHaveLength(120)
	})

	it('o WhatsApp que já está na fila é o mesmo lead, e a observação dele fica', async () => {
		const primeira = await entregar(await conversaCom())
		await db.update(lead).set({ observacao: 'anotação do Gerente' })

		const segunda = await entregar(await conversaCom())

		expect(segunda).toEqual({ leadId: primeira.leadId, novo: false })
		expect(await leads()).toHaveLength(1)
		expect((await leads())[0]?.observacao).toBe('anotação do Gerente')
	})

	it('o lead que já estava na fila sem observação ganha o resumo', async () => {
		const primeira = await entregar(await conversaCom())
		await db.update(lead).set({ observacao: null })

		await entregar(await conversaCom())

		const [mesmo] = await leads()
		expect(mesmo?.id).toBe(primeira.leadId)
		expect(mesmo?.observacao).toContain('Renda R$ 2.800')
	})

	it('incompleta, fora de QUALIFICANDO ou fora da transação da rodada: recusa, sem lead', async () => {
		const incompleta = await conversaCom({ nome: 'Carla' })
		expect((await erroDe(entregar(incompleta))).code).toBe('QUALIFICACAO_INCOMPLETA')

		const entregue = await conversaCom()
		await entregar(entregue)
		expect((await erroDe(entregar(entregue))).code).toBe('TRANSICAO_INVALIDA')

		const fora = await conversaCom({ ...QUALIFICADA, telefone: '83911112222' })
		expect((await erroDe(usecase.execute({ conversaId: fora }))).code).toBe('ENTREGA_FORA_DA_RODADA')
		expect(await leads()).toHaveLength(1)
	})
})

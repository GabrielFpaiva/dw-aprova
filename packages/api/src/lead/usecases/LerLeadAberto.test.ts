import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@lead/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { conversa, envioDeLead, lead, mensagem } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarEvento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarUnidade,
	criarVisita,
	eventosDe,
	OUTRO_CORRETOR,
	semearCampanha,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { LerLeadAberto } from './LerLeadAberto'

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor: AuthenticatedUser = { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR }
const outro: AuthenticatedUser = { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR }
const como = (usuario: AuthenticatedUser): ExecutionContext => ({ usuario })

const em = (texto: string) => new Date(`${texto}-03:00`)

describe('lead aberto (130.3) · a leitura da API', () => {
	let testBed: TestBed
	let ler: LerLeadAberto

	beforeAll(async () => {
		testBed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		ler = testBed.resolve(LerLeadAberto)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** O lead que a Duda entregou: a conversa no Instagram, o lead, a triagem, o envio e o aceite do corretor. */
	async function leadDaDuda() {
		const l = await criarLeadDaCaptura({
			nome: 'Maria da Duda',
			origem: 'INSTAGRAM',
			anuncio: '120210 · Reserva do Vale',
			createdAt: em('2026-12-10T09:10:00'),
		})
		const conversaId = randomUUID()
		await db.insert(conversa).values({
			id: conversaId,
			canal: 'INSTAGRAM',
			contato: `ig-${randomUUID()}`,
			estado: 'ENTREGUE',
			rendaCentavos: 320_000,
			fgts: true,
			carteiraAssinada: true,
			restricaoNoNome: false,
			interesse: 'Apartamento de 2 quartos',
			anuncioTitulo: 'Reserva do Vale',
			leadId: l.id,
			createdAt: em('2026-12-10T09:00:00'),
		})
		// a Duda manda até três mensagens no mesmo milissegundo: a ordem é a da gravação, não a da hora
		const mesmoInstante = em('2026-12-10T09:01:00')
		for (const [autor, texto, quando] of [
			['PESSOA', 'Oi, vi o anúncio', em('2026-12-10T09:00:30')],
			['BOT', 'Oi! Sou a Duda.', mesmoInstante],
			['BOT', 'Qual a renda da família?', mesmoInstante],
			['PESSOA', 'Uns 3.200', em('2026-12-10T09:02:00')],
		] as const) {
			await db.insert(mensagem).values({ id: randomUUID(), conversaId, autor, texto, em: quando })
		}
		await criarEvento({
			acao: 'entregar_lead',
			entidade: 'conversa',
			entidadeId: conversaId,
			dados: { novo: true },
			em: em('2026-12-10T09:10:00'),
		})
		await criarEvento({
			acao: 'triar_lead',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorNome: 'Jhulyenne Gerente',
			entidade: 'lead',
			entidadeId: l.id,
			dados: { triagem: 'NOME_LIMPO', delegada: false },
			em: em('2026-12-10T09:20:00'),
		})
		await db.insert(envioDeLead).values({
			id: randomUUID(),
			leadId: l.id,
			corretorId: CORRETOR_ID,
			enviadoPor: ADMIN_ID,
			enviadaEm: em('2026-12-10T09:30:00'),
			expiraEm: em('2026-12-10T09:35:00'),
			aceitaEm: em('2026-12-10T09:32:00'),
		})
		await db.update(lead).set({ responsavelId: CORRETOR_ID }).where(eq(lead.id, l.id))
		return { leadId: l.id, conversaId }
	}

	it('o lead da Duda: origem, o que ela apurou, o caminho na ordem e a conversa na ordem certa', async () => {
		const { leadId } = await leadDaDuda()

		const lido = await ler.execute({ id: leadId }, como(corretor))

		expect(lido.origem).toMatchObject({ canal: 'INSTAGRAM', anuncio: '120210 · Reserva do Vale' })
		expect(lido.responsavel).toEqual({ id: CORRETOR_ID, nome: 'Corretor de Teste' })
		expect(lido.apurado).toEqual({
			rendaFamiliarCentavos: 320_000,
			carteiraAssinada: true,
			fgts: true,
			restricaoNoNome: false,
			procura: 'Apartamento de 2 quartos',
		})
		expect(lido.caminho.map(p => [p.passo, p.autor])).toEqual([
			['CHEGOU', null],
			['DUDA_ENTREGOU', 'Duda'],
			['TRIAGEM', 'Jhulyenne Gerente'],
			['ENVIO', 'Admin Geral de Teste'],
			['ACEITE', 'Corretor de Teste'],
		])
		expect(lido.caminho[0]?.em).toEqual(em('2026-12-10T09:00:00'))
		expect(lido.caminho.find(p => p.passo === 'TRIAGEM')?.triagem).toBe('NOME_LIMPO')
		expect(lido.caminho.find(p => p.passo === 'ENVIO')?.corretor).toBe('Corretor de Teste')
		expect(lido.conversas).toHaveLength(1)
		expect(lido.conversas?.[0]?.mensagens.map(m => [m.autor, m.texto])).toEqual([
			['PESSOA', 'Oi, vi o anúncio'],
			['BOT', 'Oi! Sou a Duda.'],
			['BOT', 'Qual a renda da família?'],
			['PESSOA', 'Uns 3.200'],
		])
	})

	it('a gerente lê o mesmo lead', async () => {
		const { leadId } = await leadDaDuda()
		expect((await ler.execute({ id: leadId }, como(gerente))).conversas).toHaveLength(1)
	})

	it('o lead da página do anúncio, sem conversa: responde sem o bloco da conversa e sem erro', async () => {
		const l = await criarLeadDaCaptura({
			nome: 'José da Página',
			origem: 'SITE',
			anuncio: 'lp-reserva',
			campanha: 'dezembro',
			corretorOrigemId: OUTRO_CORRETOR,
		})

		const lido = await ler.execute({ id: l.id }, como(gerente))

		expect(lido).not.toHaveProperty('conversas')
		expect(lido.apurado).toBeNull()
		expect(lido.origem).toEqual({
			canal: 'SITE',
			anuncio: 'lp-reserva',
			campanha: 'dezembro',
			link: null,
			nomeDaCampanha: null,
			custoPorLeadCentavos: null,
			corretorDoLink: { id: OUTRO_CORRETOR, nome: 'Outro Corretor' },
		})
		expect(lido.caminho.map(p => p.passo)).toEqual(['CHEGOU'])
	})

	it('mensagens apagadas pela guarda de 12 meses não quebram: vem o que sobrou', async () => {
		const { leadId, conversaId } = await leadDaDuda()
		await db.delete(mensagem).where(eq(mensagem.conversaId, conversaId))

		const lido = await ler.execute({ id: leadId }, como(corretor))

		expect(lido.conversas?.[0]?.mensagens).toEqual([])
		expect(lido.apurado?.carteiraAssinada).toBe(true)
	})

	it('a conversa inteira apagada (a última mensagem levou a conversa): sem o bloco, com o caminho', async () => {
		const { leadId, conversaId } = await leadDaDuda()
		await db.delete(conversa).where(eq(conversa.id, conversaId))

		const lido = await ler.execute({ id: leadId }, como(corretor))

		expect(lido).not.toHaveProperty('conversas')
		expect(lido.apurado).toBeNull()
		expect(lido.caminho.map(p => p.passo)).toContain('ACEITE')
	})

	it('outro corretor é recusado, e a recusa não entra na trilha como leitura', async () => {
		const { leadId } = await leadDaDuda()
		expect((await erroDe(ler.execute({ id: leadId }, como(outro)))).code).toBe('LEAD_NAO_ENCONTRADO')
		expect(await eventosDe('ler_lead_aberto')).toHaveLength(0)
	})

	it('cada leitura entra na trilha, como a abertura do documento: quem leu, qual lead e se tinha conversa', async () => {
		const { leadId } = await leadDaDuda()
		await ler.execute({ id: leadId }, como(corretor))
		await ler.execute({ id: leadId }, como(gerente))

		const eventos = await eventosDe('ler_lead_aberto')
		expect(eventos).toHaveLength(2)
		expect(eventos.map(e => e.autorId).sort()).toEqual([ADMIN_ID, CORRETOR_ID].sort())
		expect(eventos[0]).toMatchObject({ entidade: 'lead', entidadeId: leadId, dados: { comConversa: true } })
	})

	it('o corretor que recebeu o envio e ainda não aceitou é recusado', async () => {
		const l = await criarLeadDaCaptura({ origem: 'INSTAGRAM' })
		await db.insert(envioDeLead).values({
			id: randomUUID(),
			leadId: l.id,
			corretorId: OUTRO_CORRETOR,
			enviadoPor: ADMIN_ID,
			enviadaEm: new Date(),
			expiraEm: new Date(Date.now() + 5 * 60 * 1000),
		})

		expect((await erroDe(ler.execute({ id: l.id }, como(outro)))).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o lead com cliente: o responsável é o do cliente, e a visita entra no caminho', async () => {
		const c = await criarCliente({ cpf: '52998224725', corretorId: CORRETOR_ID })
		const l = await criarLead({ clienteId: c.id, createdAt: em('2026-12-10T09:00:00') })
		const unidade = await criarUnidade((await criarEmpreendimento()).id)
		const i = await criarInteresse({ clienteId: c.id, unidadeId: unidade.id })
		const v = await criarVisita({
			interesseId: i.id,
			clienteId: c.id,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
			inicioEm: em('2026-12-12T10:00:00'),
			createdAt: em('2026-12-10T11:00:00'),
		})
		await criarEvento({
			acao: 'agendar_visita',
			autorTipo: 'USUARIO',
			autorNome: 'Corretor de Teste',
			entidade: 'visita',
			entidadeId: v.id,
		})

		const lido = await ler.execute({ id: l.id }, como(corretor))

		expect(lido.responsavel?.id).toBe(CORRETOR_ID)
		const visita = lido.caminho.find(p => p.passo === 'VISITA')
		expect(visita).toMatchObject({ autor: 'Corretor de Teste', visitaEm: em('2026-12-12T10:00:00') })
		expect((await erroDe(ler.execute({ id: l.id }, como(outro)))).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('a campanha: a gerente vê o nome e o custo do mês da chegada; o corretor, só o nome', async () => {
		await semearCampanha({ gasto: { dia: '2026-12-05', centavos: 9000 } })
		const l = await criarLeadDaCaptura({
			anuncio: '120001 · Use seu FGTS',
			origem: 'INSTAGRAM',
			responsavelId: CORRETOR_ID,
			createdAt: em('2026-12-10T09:10:00'),
		})
		await criarLeadDaCaptura({ anuncio: '120001', createdAt: em('2026-12-11T09:00:00') })

		const doGerente = await ler.execute({ id: l.id }, como(gerente))
		expect(doGerente.origem).toMatchObject({
			nomeDaCampanha: '[IA] FGTS na entrada',
			custoPorLeadCentavos: 4500,
		})
		expect(doGerente).not.toHaveProperty('chegouEm')
		expect((await ler.execute({ id: l.id }, como(corretor))).origem).toMatchObject({
			nomeDaCampanha: '[IA] FGTS na entrada',
			custoPorLeadCentavos: null,
		})
	})
})

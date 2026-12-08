import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import {
	conversa,
	envioDeLead,
	eventoAuditoria,
	lead,
	mensagem,
	notificacao,
	pedidoTitular,
} from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarLead,
	criarLeadDaCaptura,
	criarPedidoTitular,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq, sql } from 'drizzle-orm'
import { ApagarLeadSemContato } from './ApagarLeadSemContato'

const AGORA = new Date('2027-12-10T11:00:00Z')
/** 12 meses antes de `AGORA`: o que a rotina passa (D-35). */
const ANTES_DE = new Date('2026-12-10T11:00:00Z')
const VELHO = new Date('2026-11-01T12:00:00Z')
const RECENTE = new Date('2027-06-01T12:00:00Z')
const sistema = { sistema: true as const }
const codigo = async (promessa: Promise<unknown>) => (await erroDe(promessa)).code

/** Alguém do banco esperando uma trava: a corrida chegou aonde o teste quer. */
async function alguemEsperandoTrava(timeoutMs = 3000): Promise<boolean> {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

const leadVelho = () => criarLeadDaCaptura({ createdAt: VELHO, observacao: 'Renda R$ 2.800, tem FGTS.' })

async function conversaDo(leadId: string, ...mensagens: [autor: 'PESSOA' | 'BOT' | 'EQUIPE', em: Date][]) {
	const id = randomUUID()
	await db
		.insert(conversa)
		.values({ id, canal: 'INSTAGRAM', contato: randomUUID(), estado: 'ENTREGUE', leadId })
	for (const [autor, em] of mensagens)
		await db.insert(mensagem).values({ id: randomUUID(), conversaId: id, autor, texto: 'oi', em })
	return id
}

async function evento(leadId: string, acao: string, autorTipo: 'USUARIO' | 'SISTEMA' | 'CLIENTE', em: Date) {
	const id = randomUUID()
	await db.insert(eventoAuditoria).values({
		id,
		acao,
		autorTipo,
		autorId: autorTipo === 'USUARIO' ? ADMIN_ID : null,
		entidade: 'lead',
		entidadeId: leadId,
		dados: {},
		em,
	})
	return id
}

const envio = (leadId: string, enviadaEm: Date, expiraEm: Date) =>
	db.insert(envioDeLead).values({
		id: randomUUID(),
		leadId,
		corretorId: CORRETOR_ID,
		enviadoPor: ADMIN_ID,
		enviadaEm,
		expiraEm,
	})

/** Um pedido do lead já respondido: o que fica, sem titular, como prova (D-35). */
const pedidoRespondido = (leadId: string) =>
	criarPedidoTitular({
		clienteId: null,
		leadId,
		registradoPor: ADMIN_ID,
		recebidoEm: VELHO,
		tipo: 'CORRECAO',
		estado: 'RESPONDIDO',
		meioConfirmacao: 'CONTATO_CADASTRADO',
		encerradoEm: VELHO,
		respostaEmail: 'SEM_EMAIL',
		respostaCanal: 'WHATSAPP',
	})

const existe = async (id: string) => (await db.select().from(lead).where(eq(lead.id, id))).length === 1

describe('lead sem cliente apagado depois de 12 meses sem contato (D-35)', () => {
	let bed: TestBed
	let apagar: ApagarLeadSemContato
	const executar = (leadId: string) => apagar.execute({ leadId, antesDe: ANTES_DE, agora: AGORA }, sistema)

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		apagar = bed.resolve(ApagarLeadSemContato)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.destroy()
	})

	it('apaga o lead com as conversas, os envios e as notificações; o pedido encerrado fica sem titular, e a auditoria fica', async () => {
		const l = await leadVelho()
		const conversaId = await conversaDo(l.id, ['PESSOA', VELHO], ['BOT', VELHO])
		await envio(l.id, VELHO, new Date(VELHO.getTime() + 5 * 60_000))
		const doEnvio = await evento(l.id, 'enviar_lead', 'USUARIO', VELHO)
		await db.insert(notificacao).values({
			id: randomUUID(),
			destinatarioId: CORRETOR_ID,
			tipo: 'LEAD_ENVIADO',
			titulo: 'Lead enviado a você',
			descricao: 'Pessoa da Captura · aceite em até 5 minutos',
			entidade: 'lead',
			entidadeId: l.id,
			eventoAuditoriaId: doEnvio,
			email: 'DESLIGADO',
		})
		const pedido = await pedidoRespondido(l.id)

		expect(await executar(l.id)).toEqual({ conversas: 1, envios: 1, notificacoes: 1, pedidos: 1 })

		expect(await existe(l.id)).toBe(false)
		expect(await db.select().from(conversa).where(eq(conversa.id, conversaId))).toEqual([])
		expect(await db.select().from(mensagem)).toEqual([])
		expect(await db.select().from(envioDeLead)).toEqual([])
		expect(await db.select().from(notificacao)).toEqual([])
		const [ficou] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, pedido.id))
		expect(ficou).toMatchObject({
			clienteId: null,
			leadId: null,
			titularApagadoEm: AGORA,
			estado: 'RESPONDIDO',
		})
		// a trilha de antes fica (só ids), e a exclusão entra nela sem nome nem telefone
		expect(await eventosDe('enviar_lead')).toHaveLength(1)
		const [apagado] = await eventosDe('apagar_lead_sem_contato')
		expect(apagado).toMatchObject({
			entidade: 'lead',
			entidadeId: l.id,
			clienteId: null,
			autorTipo: 'SISTEMA',
		})
		expect(apagado?.dados).toEqual({
			antesDe: ANTES_DE.toISOString(),
			conversas: 1,
			envios: 1,
			notificacoes: 1,
			pedidos: 1,
		})
	})

	describe('o contato segura o lead', () => {
		const casos: [string, (leadId: string) => Promise<unknown>][] = [
			['ação de alguém da equipe', id => evento(id, 'registrar_contato', 'USUARIO', RECENTE)],
			[
				'a pessoa mandando a página de captura de novo',
				id => evento(id, 'capturar_lead', 'SISTEMA', RECENTE),
			],
			[
				'mensagem da pessoa numa conversa ligada',
				id => conversaDo(id, ['PESSOA', VELHO], ['PESSOA', RECENTE]),
			],
			// review da B: a equipe escrevendo no Direct é ação de alguém da equipe (item 1)
			['mensagem da equipe no Direct', id => conversaDo(id, ['PESSOA', VELHO], ['EQUIPE', RECENTE])],
			[
				'pedido do titular recebido há menos de 12 meses',
				id =>
					criarPedidoTitular({
						clienteId: null,
						leadId: id,
						registradoPor: ADMIN_ID,
						recebidoEm: RECENTE,
						tipo: 'CORRECAO',
						estado: 'RESPONDIDO',
						meioConfirmacao: 'CONTATO_CADASTRADO',
						encerradoEm: RECENTE,
						respostaEmail: 'SEM_EMAIL',
						respostaCanal: 'WHATSAPP',
					}),
			],
		]
		for (const [nome, contato] of casos)
			it(nome, async () => {
				const l = await leadVelho()
				await contato(l.id)
				expect(await codigo(executar(l.id))).toBe('LEAD_AINDA_EM_USO')
				expect(await existe(l.id)).toBe(true)
			})

		it('o lead que nasceu há menos de 12 meses', async () => {
			const l = await criarLeadDaCaptura({ createdAt: RECENTE })
			expect(await codigo(executar(l.id))).toBe('LEAD_AINDA_EM_USO')
		})

		it('o que o sistema faz sozinho e o que a Duda diz não contam', async () => {
			const l = await leadVelho()
			await evento(l.id, 'triar_lead', 'SISTEMA', RECENTE)
			await conversaDo(l.id, ['PESSOA', VELHO], ['BOT', RECENTE])
			expect(await executar(l.id)).toMatchObject({ conversas: 1 })
			expect(await existe(l.id)).toBe(false)
		})
	})

	it('fica de fora: o lead com cliente, o envio esperando aceite e o pedido aberto; o envio vencido não segura', async () => {
		const comCliente = await criarLead({
			clienteId: (await criarCliente({ nome: 'Ana' })).id,
			createdAt: VELHO,
		})
		expect(await codigo(executar(comCliente.id))).toBe('LEAD_AINDA_EM_USO')
		expect(await existe(comCliente.id)).toBe(true)

		const esperandoAceite = await leadVelho()
		await envio(esperandoAceite.id, VELHO, new Date(AGORA.getTime() + 60_000))
		expect(await codigo(executar(esperandoAceite.id))).toBe('LEAD_AINDA_EM_USO')

		const comPedidoAberto = await leadVelho()
		await criarPedidoTitular({
			clienteId: null,
			leadId: comPedidoAberto.id,
			registradoPor: ADMIN_ID,
			recebidoEm: VELHO,
		})
		expect(await codigo(executar(comPedidoAberto.id))).toBe('LEAD_AINDA_EM_USO')

		const envioVencido = await leadVelho()
		await envio(envioVencido.id, VELHO, new Date(VELHO.getTime() + 5 * 60_000))
		expect(await executar(envioVencido.id)).toMatchObject({ envios: 1 })
	})

	it('o lead que já saiu: LEAD_NAO_ENCONTRADO', async () => {
		expect(await codigo(executar(randomUUID()))).toBe('LEAD_NAO_ENCONTRADO')
	})

	describe('o contato chegando enquanto a rotina apaga', () => {
		async function segurando(
			trabalho: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<void>,
		) {
			let liberar = () => {}
			const espera = new Promise<void>(resolve => {
				liberar = resolve
			})
			const feito = db.transaction(async tx => {
				await trabalho(tx)
				await espera
			})
			return { liberar, feito }
		}

		it('a equipe mexe no lead: a rotina espera a trava, vê o contato e não apaga', async () => {
			const l = await leadVelho()
			const fora = await segurando(async tx => {
				await tx.select().from(lead).where(eq(lead.id, l.id)).for('update')
				await tx.insert(eventoAuditoria).values({
					id: randomUUID(),
					acao: 'registrar_contato',
					autorTipo: 'USUARIO',
					autorId: ADMIN_ID,
					entidade: 'lead',
					entidadeId: l.id,
					dados: {},
					em: AGORA,
				})
			})
			const rotina = codigo(executar(l.id))
			const esperou = await alguemEsperandoTrava()
			fora.liberar()
			await fora.feito

			expect(esperou).toBe(true)
			expect(await rotina).toBe('LEAD_AINDA_EM_USO')
			expect(await existe(l.id)).toBe(true)
		})

		it('a pessoa escreve na conversa ligada: a rotina espera a conversa, vê a mensagem e não apaga', async () => {
			const l = await leadVelho()
			const conversaId = await conversaDo(l.id, ['PESSOA', VELHO])
			const fora = await segurando(async tx => {
				await tx.select().from(conversa).where(eq(conversa.id, conversaId)).for('update')
				await tx
					.insert(mensagem)
					.values({ id: randomUUID(), conversaId, autor: 'PESSOA', texto: 'voltei', em: AGORA })
			})
			const rotina = codigo(executar(l.id))
			const esperou = await alguemEsperandoTrava()
			fora.liberar()
			await fora.feito

			expect(esperou).toBe(true)
			expect(await rotina).toBe('LEAD_AINDA_EM_USO')
			expect((await db.select().from(mensagem)).map(m => m.texto).sort()).toEqual(['oi', 'voltei'])
		})
	})
})

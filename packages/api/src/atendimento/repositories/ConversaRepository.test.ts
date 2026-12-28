import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Conversa } from '@atendimento/entities'
import { Canal, EstadoConversa } from '@atendimento/enums'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { db } from '@shared/db/drizzle'
import { conversa as conversaTable, lead } from '@shared/db/drizzle/schema'
import { TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { ConversaRepository } from './ConversaRepository'

/** O Drizzle pendura o erro do Postgres em `cause` (ver `lead.check.test.ts`). */
const constraintViolada = (erro: unknown): string | null => {
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const { constraint, cause } = atual as { constraint?: unknown; cause?: unknown }
		if (typeof constraint === 'string') return constraint
		if (cause === atual) break
		atual = cause
	}
	return null
}

const T = new Date('2026-12-03T12:00:00Z')

const QUALIFICADA = {
	rendaCentavos: 280_050,
	carteiraAssinada: true,
	fgts: false,
	restricaoNoNome: true,
	nome: 'Maria',
	telefone: '83998765432',
	interesse: '2 quartos em Mangabeira',
}

describe('ConversaRepository', () => {
	let testBed: TestBed
	let repository: ConversaRepository
	let leads: LeadRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, LEAD_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ConversaRepository)
		leads = testBed.resolve(LeadRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const novoLead = async () => {
		const lead = Lead.capturar({ nome: 'Maria', telefone: '83998765432' })
		await leads.save(lead)
		return lead.id.value
	}

	it('devolve null para quem não tem conversa', async () => {
		expect(await repository.findByContato(Canal.INSTAGRAM, '1784')).toBeNull()
	})

	it('salva e lê de volta a qualificação, o anúncio, o lead e a hora da equipe', async () => {
		const conversa = Conversa.abrir({
			canal: Canal.INSTAGRAM,
			contato: '1784',
			anuncioId: '120210',
			anuncioTitulo: 'Mangabeira',
		})
		conversa.qualificar(QUALIFICADA)
		conversa.entregue(await novoLead())
		conversa.equipeEscreveu(T)
		await repository.save(conversa)

		const lida = await repository.findByContato(Canal.INSTAGRAM, '1784')
		expect(lida?.props()).toEqual(conversa.props())
		expect((await repository.findById(conversa.id.value))?.estado).toBe(EstadoConversa.COM_PESSOA)
	})

	it('salva e lê de volta o chamado e o perfil', async () => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		conversa.chamouPessoa(T, { motivo: 'Perguntou de um imóvel usado' })
		conversa.guardarPerfil({ nome: 'Carla Mendes', username: 'carla.m' })
		await repository.save(conversa)
		const lida = await repository.findById(conversa.id.value)
		expect(lida?.props()).toEqual(conversa.props())
		expect(lida?.chamadoMotivo).toBe('Perguntou de um imóvel usado')
	})

	it('save de novo atualiza o estado', async () => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		await repository.save(conversa)
		conversa.qualificar({ fgts: true })
		conversa.veioDoAnuncio('120210', 'Mangabeira')
		conversa.semInteresse()
		await repository.save(conversa)

		const lida = await repository.findById(conversa.id.value)
		expect(lida?.estado).toBe(EstadoConversa.ENCERRADA)
		expect(lida?.qualificacao.fgts).toBe(true)
		expect(lida?.anuncioId).toBe('120210')
	})

	it('abre uma conversa só por pessoa no canal', async () => {
		const primeira = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		const segunda = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		const noWhatsApp = Conversa.abrir({ canal: Canal.WHATSAPP, contato: '1784' })

		const abertas = await db.transaction(async tx => [
			await repository.abrirSeAusente(primeira, tx),
			await repository.abrirSeAusente(segunda, tx),
			await repository.abrirSeAusente(noWhatsApp, tx),
		])

		expect(abertas).toEqual([true, false, true])
		expect((await repository.findByContato(Canal.INSTAGRAM, '1784'))?.id.value).toBe(primeira.id.value)
	})

	it('lê com trava dentro da transação', async () => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		await repository.save(conversa)
		const lida = await db.transaction(tx => repository.findByContatoForUpdate(Canal.INSTAGRAM, '1784', tx))
		expect(lida?.id.value).toBe(conversa.id.value)
	})

	it('o banco recusa estado fora da lista', async () => {
		const erro = await erroDe(
			db
				.insert(conversaTable)
				.values({ id: crypto.randomUUID(), canal: 'INSTAGRAM', contato: '1', estado: 'X' }),
		)
		expect(constraintViolada(erro)).toBe('conversa_estado_valido')
	})

	it('o banco não deixa apagar o lead de uma conversa', async () => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		conversa.qualificar(QUALIFICADA)
		const leadId = await novoLead()
		conversa.entregue(leadId)
		await repository.save(conversa)

		const erro = await erroDe(db.delete(lead).where(eq(lead.id, leadId)))
		expect(constraintViolada(erro)).toBe('conversa_lead_id_lead_id_fk')
	})
})

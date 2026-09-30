import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { Lead } from '@lead/entities'
import { EstadoLead, TriagemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import type { BaseError } from '@shared/types/BaseError'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { sql } from 'drizzle-orm'
import { TriarLead } from './TriarLead'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

/** A triagem do lead (task 62, decisão 5): o Gerente tria qualquer lead; o correspondente, o delegado a ele. */
describe('TriarLead', () => {
	let bed: TestBed
	let usecase: TriarLead
	let leads: LeadRepository
	let lead: Lead
	let cliente: Awaited<ReturnType<typeof criarCliente>>

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY, NEGOCIACAO_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(TriarLead)
		leads = bed.resolve(LeadRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		cliente = await criarCliente({ corretorId: CORRETOR_ID })
		lead = Lead.create({ clienteId: cliente.id })
		lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
		await leads.save(lead)
	})

	afterAll(async () => {
		await bed.destroy()
	})

	it('o Gerente tria, e o lead guarda o resultado sem mudar de estado', async () => {
		const saida = await usecase.execute(
			{ id: lead.id.value, triagem: TriagemDoLead.NOME_LIMPAVEL, descricao: 'deve à loja' },
			gerente,
		)
		expect(saida).toMatchObject({ triagem: TriagemDoLead.NOME_LIMPAVEL, triagemDescricao: 'deve à loja' })

		const lido = await leads.findByIdNoEscopo(lead.id.value)
		expect(lido?.triagem).toBe(TriagemDoLead.NOME_LIMPAVEL)
		expect(lido?.triadaPor?.value).toBe(ADMIN_ID)
		expect(lido?.estado).toBe(EstadoLead.CONTATO_PENDENTE)
	})

	it('deixa o evento sem a descrição, que é texto livre sobre a pessoa', async () => {
		await usecase.execute(
			{ id: lead.id.value, triagem: TriagemDoLead.OUTRO, descricao: 'mora fora' },
			gerente,
		)

		const [evento] = await eventosDe('triar_lead')
		expect(evento).toMatchObject({
			entidade: 'lead',
			entidadeId: lead.id.value,
			clienteId: lead.clienteId?.value,
			autorId: ADMIN_ID,
			dados: { triagem: TriagemDoLead.OUTRO, delegada: false },
		})
		expect(JSON.stringify(evento?.dados)).not.toContain('mora fora')
	})

	it('OUTRO sem descrição é 422, e nada muda', async () => {
		const erro = await erroDe(usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.OUTRO }, gerente))
		expect((erro as BaseError).code).toBe('DESCRICAO_OBRIGATORIA')
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagem).toBeNull()
	})

	it('o correspondente tria o lead delegado a ele, e a delegação acaba', async () => {
		lead.delegarTriagem(CORRESPONDENTE_ID)
		await leads.salvarTriagem(lead)

		await usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_SUJO }, correspondente)

		const lido = await leads.findByIdNoEscopo(lead.id.value)
		expect(lido?.triagem).toBe(TriagemDoLead.NOME_SUJO)
		expect(lido?.triadaPor?.value).toBe(CORRESPONDENTE_ID)
		expect(lido?.triagemDelegadaA).toBeNull()
		const [evento] = await eventosDe('triar_lead')
		expect(evento?.dados).toMatchObject({ delegada: true })
	})

	it('o correspondente não alcança o lead que não é delegado a ele', async () => {
		const outro = await criarCorrespondente()
		lead.delegarTriagem(outro.id)
		await leads.salvarTriagem(lead)

		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_SUJO }, correspondente),
		)
		expect((erro as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagem).toBeNull()
	})

	it('o correspondente que já saiu, ou mudou de papel, não tria nem o que ficou delegado a ele', async () => {
		lead.delegarTriagem(CORRESPONDENTE_ID)
		await leads.salvarTriagem(lead)

		for (const mudanca of [sql`ativo = false`, sql`papel = 'CORRETOR'`]) {
			await db.execute(sql`update usuario set ${mudanca} where id = ${CORRESPONDENTE_ID}`)
			const erro = await erroDe(
				usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_SUJO }, correspondente),
			)
			expect((erro as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
			await db.execute(
				sql`update usuario set ativo = true, papel = 'CORRESPONDENTE' where id = ${CORRESPONDENTE_ID}`,
			)
		}
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagem).toBeNull()
	})

	it('nem o que não foi delegado a ninguém', async () => {
		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_SUJO }, correspondente),
		)
		expect((erro as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o corretor não tria', async () => {
		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_LIMPO }, corretor),
		)
		expect((erro as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('lead que não existe é 404', async () => {
		const erro = await erroDe(
			usecase.execute({ id: crypto.randomUUID(), triagem: TriagemDoLead.NOME_LIMPO }, gerente),
		)
		expect((erro as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})
	/**
	 * Review da #187: a C01 velha tria o lead que já saiu da fila. A delegação fica gravada (volta se o
	 * lead voltar), mas triar dali seria trabalho sobre o que a fila já não mostra: 409, nada gravado.
	 */
	it('o correspondente não tria o lead delegado que saiu da fila', async () => {
		lead.delegarTriagem(CORRESPONDENTE_ID)
		await leads.salvarTriagem(lead)
		const unidade = await criarUnidade((await criarEmpreendimento()).id)
		await criarNegociacao({ clienteId: cliente.id, unidadeId: unidade.id, corretorId: CORRETOR_ID })

		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_SUJO }, correspondente),
		)
		expect((erro as BaseError).code).toBe('LEAD_FORA_DA_FILA')
		const lido = await leads.findByIdNoEscopo(lead.id.value)
		expect(lido?.triagem).toBeNull()
		expect(lido?.triagemDelegadaA?.value).toBe(CORRESPONDENTE_ID)
	})

	it('encerrado também', async () => {
		lead.delegarTriagem(CORRESPONDENTE_ID)
		lead.encerrarSemPossibilidade()
		await leads.save(lead)
		await leads.salvarTriagem(lead)

		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_SUJO }, correspondente),
		)
		expect((erro as BaseError).code).toBe('LEAD_FORA_DA_FILA')
	})
})

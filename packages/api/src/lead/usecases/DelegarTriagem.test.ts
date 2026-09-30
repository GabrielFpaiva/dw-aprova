import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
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
import { eq, sql } from 'drizzle-orm'
import { DelegarTriagem } from './DelegarTriagem'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

/** O Gerente passa a triagem de um lead a um correspondente ativo (task 62, decisão 5). */
describe('DelegarTriagem', () => {
	let bed: TestBed
	let usecase: DelegarTriagem
	let leads: LeadRepository
	let lead: Lead

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY, NEGOCIACAO_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(DelegarTriagem)
		leads = bed.resolve(LeadRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		lead = Lead.capturar({ nome: 'Ana Souza', telefone: '83999998888' })
		await leads.capturar(lead)
	})

	afterAll(async () => {
		await bed.destroy()
	})

	it('grava a delegação e devolve o nome do correspondente', async () => {
		const saida = await usecase.execute({ id: lead.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente)
		expect(saida).toMatchObject({
			correspondenteId: CORRESPONDENTE_ID,
			correspondente: 'Correspondente de Teste',
		})
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagemDelegadaA?.value).toBe(CORRESPONDENTE_ID)

		const [evento] = await eventosDe('delegar_triagem')
		expect(evento).toMatchObject({
			entidade: 'lead',
			entidadeId: lead.id.value,
			clienteId: null,
			autorId: ADMIN_ID,
			dados: { correspondenteId: CORRESPONDENTE_ID, correspondenteNome: 'Correspondente de Teste' },
		})
	})

	it('delegar de novo troca o correspondente', async () => {
		const outro = await criarCorrespondente()
		await usecase.execute({ id: lead.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente)
		await usecase.execute({ id: lead.id.value, correspondenteId: outro.id }, gerente)
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagemDelegadaA?.value).toBe(outro.id)
	})

	it('recusa quem não é correspondente', async () => {
		const erro = await erroDe(usecase.execute({ id: lead.id.value, correspondenteId: CORRETOR_ID }, gerente))
		expect((erro as BaseError).code).toBe('CORRESPONDENTE_INVALIDO')
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagemDelegadaA).toBeNull()
	})

	it('recusa o correspondente desativado', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente),
		)
		expect((erro as BaseError).code).toBe('CORRESPONDENTE_INVALIDO')
	})

	it('recusa quem não existe', async () => {
		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, correspondenteId: crypto.randomUUID() }, gerente),
		)
		expect((erro as BaseError).code).toBe('CORRESPONDENTE_INVALIDO')
	})

	it('lead que não existe é 404', async () => {
		const erro = await erroDe(
			usecase.execute({ id: crypto.randomUUID(), correspondenteId: CORRESPONDENTE_ID }, gerente),
		)
		expect((erro as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('só o Gerente delega', async () => {
		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, correspondenteId: CORRESPONDENTE_ID }, correspondente),
		)
		expect((erro as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('não reinicia a espera da fila', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID })
		const doCliente = Lead.create({ clienteId: cliente.id })
		await leads.save(doCliente)
		const espera = async () =>
			(
				await db.execute<{ updated_at: string }>(
					sql`select updated_at from lead where id = ${doCliente.id.value}`,
				)
			).rows[0]?.updated_at
		const antes = await espera()
		await usecase.execute({ id: doCliente.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente)
		expect(await espera()).toEqual(antes)
	})
	/**
	 * Review da #187: a A02 velha delega o lead que já saiu da fila (encerrado, ou com negociação viva).
	 * A C01 lê na régua da fila, então a delegação ficaria presa onde ninguém a vê: 409, nada gravado.
	 */
	it('o lead que saiu da fila (encerrado) não é delegado: 409 LEAD_FORA_DA_FILA', async () => {
		lead.encerrarSemPossibilidade()
		await leads.save(lead)

		const erro = await erroDe(
			usecase.execute({ id: lead.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente),
		)
		expect((erro as BaseError).code).toBe('LEAD_FORA_DA_FILA')
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagemDelegadaA).toBeNull()
	})

	it('nem o de quem já negocia', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID })
		const doCliente = Lead.create({ clienteId: cliente.id })
		await leads.save(doCliente)
		const unidade = await criarUnidade((await criarEmpreendimento()).id)
		await criarNegociacao({ clienteId: cliente.id, unidadeId: unidade.id, corretorId: CORRETOR_ID })

		const erro = await erroDe(
			usecase.execute({ id: doCliente.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente),
		)
		expect((erro as BaseError).code).toBe('LEAD_FORA_DA_FILA')
		expect((await leads.findByIdNoEscopo(doCliente.id.value))?.triagemDelegadaA).toBeNull()
	})
})

import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { ADMIN_ID, CORRESPONDENTE_ID, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { RetomarTriagem } from './RetomarTriagem'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

/** O Gerente pega de volta a triagem delegada (task 62). */
describe('RetomarTriagem', () => {
	let bed: TestBed
	let usecase: RetomarTriagem
	let leads: LeadRepository
	let lead: Lead

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(RetomarTriagem)
		leads = bed.resolve(LeadRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		lead = Lead.capturar({ nome: 'Ana Souza', telefone: '83999998888' })
		await leads.capturar(lead)
		lead.delegarTriagem(CORRESPONDENTE_ID)
		await leads.salvarTriagem(lead)
	})

	afterAll(async () => {
		await bed.destroy()
	})

	it('encerra a delegação e deixa o evento com quem a tinha', async () => {
		expect(await usecase.execute({ id: lead.id.value }, gerente)).toEqual({
			correspondenteId: CORRESPONDENTE_ID,
		})
		expect((await leads.findByIdNoEscopo(lead.id.value))?.triagemDelegadaA).toBeNull()

		const [evento] = await eventosDe('retomar_triagem')
		expect(evento).toMatchObject({
			entidadeId: lead.id.value,
			autorId: ADMIN_ID,
			dados: { correspondenteId: CORRESPONDENTE_ID },
		})
	})

	it('sem delegação é 409, sem evento: a tela estava velha', async () => {
		await usecase.execute({ id: lead.id.value }, gerente)
		const erro = await erroDe(usecase.execute({ id: lead.id.value }, gerente))
		expect((erro as BaseError).code).toBe('TRIAGEM_NAO_DELEGADA')
		expect(await eventosDe('retomar_triagem')).toHaveLength(1)
	})

	it('lead que não existe é 404', async () => {
		const erro = await erroDe(usecase.execute({ id: crypto.randomUUID() }, gerente))
		expect((erro as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('só o Gerente retoma', async () => {
		const erro = await erroDe(usecase.execute({ id: lead.id.value }, correspondente))
		expect((erro as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, eventosDe, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { EncerrarSemPossibilidade } from './EncerrarSemPossibilidade'

const CPF_A = '52998224725'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('EncerrarSemPossibilidade', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let encerrar: EncerrarSemPossibilidade
	let leadId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		encerrar = testBed.resolve(EncerrarSemPossibilidade)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)
		leadId = lead.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('encerra o lead', async () => {
		const { estado } = await encerrar.execute({ id: leadId }, como(Papel.CORRETOR))

		expect(estado).toBe(EstadoLead.SEM_POSSIBILIDADE)
	})

	it('deixa o evento de auditoria', async () => {
		await encerrar.execute({ id: leadId }, como(Papel.CORRETOR))

		const [evento] = await eventosDe('encerrar_sem_possibilidade')
		expect(evento).toMatchObject({
			entidade: 'lead',
			entidadeId: leadId,
			dados: { estado: EstadoLead.SEM_POSSIBILIDADE },
		})
	})

	it('recusa lead que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			encerrar.execute({ id: '00000000-0000-4000-8000-000000000000' }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o corretor não encerra lead de carteira alheia, e o erro não revela que ele existe', async () => {
		const { error } = await tryCatchAsync(() =>
			encerrar.execute({ id: leadId }, como(Papel.CORRETOR, OUTRO_CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
	})

	it('o correspondente não encerra lead', async () => {
		const { error } = await tryCatchAsync(() => encerrar.execute({ id: leadId }, como(Papel.CORRESPONDENTE)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})

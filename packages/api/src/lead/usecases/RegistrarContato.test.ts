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
import { RegistrarContato } from './RegistrarContato'

const CPF_A = '52998224725'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('RegistrarContato', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let registrarContato: RegistrarContato
	let leadId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		registrarContato = testBed.resolve(RegistrarContato)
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

	it('move o lead para o estado informado', async () => {
		const { estado } = await registrarContato.execute(
			{ id: leadId, estado: EstadoLead.CONTATO_PENDENTE },
			como(Papel.CORRETOR),
		)

		expect(estado).toBe(EstadoLead.CONTATO_PENDENTE)
		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.CONTATO_PENDENTE)
	})

	it('deixa o evento de auditoria com o estado novo', async () => {
		await registrarContato.execute({ id: leadId, estado: EstadoLead.CONTATO_PENDENTE }, como(Papel.CORRETOR))

		const [evento] = await eventosDe('registrar_contato')
		expect(evento).toMatchObject({
			entidade: 'lead',
			entidadeId: leadId,
			autorId: CORRETOR_ID,
			dados: { estado: EstadoLead.CONTATO_PENDENTE },
		})
	})

	it('recusa salto inválido', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute({ id: leadId, estado: EstadoLead.EM_AVALIACAO }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('TRANSICAO_INVALIDA')
	})

	it('recusa recuperar por aqui, porque recuperar exige motivo', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute({ id: leadId, estado: EstadoLead.RECUPERADO }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LIBERACAO_EXIGE_MOTIVO')
	})

	it('recusa lead que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute(
				{ id: '00000000-0000-4000-8000-000000000000', estado: EstadoLead.CONTATO_PENDENTE },
				como(Papel.CORRETOR),
			),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o corretor não mexe em lead de carteira alheia, e o erro não revela que ele existe', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute(
				{ id: leadId, estado: EstadoLead.CONTATO_PENDENTE },
				como(Papel.CORRETOR, OUTRO_CORRETOR),
			),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
	})

	it('o correspondente não mexe em lead', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute(
				{ id: leadId, estado: EstadoLead.CONTATO_PENDENTE },
				como(Papel.CORRESPONDENTE),
			),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	/** Task 63: o lead da captura aceito entra na carteira do responsável, e ele registra o contato. */
	it('o responsável registra o contato do lead da captura; outro corretor não o acha', async () => {
		const capturado = Lead.capturar({ nome: 'Ana', telefone: '83999998888' })
		await leads.capturar(capturado)
		capturado.receberResponsavel(CORRETOR_ID)
		await leads.gravarResponsavel(capturado)

		const { error } = await tryCatchAsync(() =>
			registrarContato.execute(
				{ id: capturado.id.value, estado: EstadoLead.CONTATO_PENDENTE },
				como(Papel.CORRETOR, OUTRO_CORRETOR),
			),
		)
		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')

		const { estado } = await registrarContato.execute(
			{ id: capturado.id.value, estado: EstadoLead.CONTATO_PENDENTE },
			como(Papel.CORRETOR),
		)
		expect(estado).toBe(EstadoLead.CONTATO_PENDENTE)
	})
})

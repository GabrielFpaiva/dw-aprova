import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { LIMITE_PADRAO } from '@shared/objects'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ListarLeads } from './ListarLeads'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('ListarLeads', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let listarLeads: ListarLeads
	let meuClienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		listarLeads = testBed.resolve(ListarLeads)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()

		const meu = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		const alheio = Cliente.create({ cpf: CPF_B, corretorId: OUTRO_CORRETOR })
		await clientes.save(meu)
		await clientes.save(alheio)
		meuClienteId = meu.id.value

		await leads.save(Lead.create({ clienteId: meu.id.value }))
		await leads.save(Lead.create({ clienteId: alheio.id.value }))
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o administrador geral vê a fila inteira', async () => {
		const resultado = await listarLeads.execute({}, como(Papel.ADMIN_GERAL))

		expect(resultado.leads).toHaveLength(2)
	})

	it('o corretor vê só os leads da própria carteira', async () => {
		const resultado = await listarLeads.execute({}, como(Papel.CORRETOR))

		expect(resultado.leads).toHaveLength(1)
		expect(resultado.leads[0]?.clienteId).toBe(meuClienteId)
	})

	it('aplica o limite padrão quando ninguém pede página', async () => {
		const { limite, offset } = await listarLeads.execute({}, como(Papel.ADMIN_GERAL))

		expect(limite).toBe(LIMITE_PADRAO)
		expect(offset).toBe(0)
	})

	it('respeita o limite pedido, e a segunda página traz o resto', async () => {
		const primeira = await listarLeads.execute({ limite: 1 }, como(Papel.ADMIN_GERAL))
		const segunda = await listarLeads.execute({ limite: 1, offset: 1 }, como(Papel.ADMIN_GERAL))

		expect(primeira.leads).toHaveLength(1)
		expect(segunda.leads).toHaveLength(1)
		expect(segunda.leads[0]?.id).not.toBe(primeira.leads[0]?.id)
	})

	it('o correspondente não vê lead', async () => {
		const resultado = await listarLeads.execute({}, como(Papel.CORRESPONDENTE))

		expect(resultado.leads).toEqual([])
	})

	it('o administrador de imóveis é barrado', async () => {
		const { error } = await tryCatchAsync(() => listarLeads.execute({}, como(Papel.ADMIN_IMOVEIS)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('sem sessão não passa', async () => {
		const { error } = await tryCatchAsync(() => listarLeads.execute({}, {}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})

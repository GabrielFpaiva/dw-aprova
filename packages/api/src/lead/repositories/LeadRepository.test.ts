import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import {
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { LeadRepository } from './LeadRepository'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

describe('LeadRepository', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const clienteSalvo = async (cpf: string, corretorId?: string) => {
		const cliente = Cliente.create({ cpf, corretorId })
		await clientes.save(cliente)
		return cliente
	}

	it('grava e lê pelo id', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		expect((await leads.findByIdNoEscopo(lead.id.value))?.estado).toBe(EstadoLead.NOVO)
	})

	it('acha pelo cliente', async () => {
		const cliente = await clienteSalvo(CPF_A)
		await leads.save(Lead.create({ clienteId: cliente.id.value }))

		expect((await leads.findByClienteId(cliente.id.value))?.clienteId.value).toBe(cliente.id.value)
	})

	it('preserva o rastro da liberação na ida e na volta', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		lead.liberar({ motivo: 'Comprovou renda por fora', usuarioId: CORRETOR_ID })
		await leads.save(lead)

		const lido = await leads.findByIdNoEscopo(lead.id.value)

		expect(lido?.estado).toBe(EstadoLead.RECUPERADO)
		expect(lido?.motivoLiberacao).toBe('Comprovou renda por fora')
		expect(lido?.liberadoPor?.value).toBe(CORRETOR_ID)
		expect(lido?.liberadoEm).toBeInstanceOf(Date)
	})

	it('regrava o mesmo lead sem duplicar', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
		await leads.save(lead)

		expect((await leads.findByIdNoEscopo(lead.id.value))?.estado).toBe(EstadoLead.CONTATO_PENDENTE)
		expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
	})

	describe('insertOrFind', () => {
		it('abre o lead de quem ainda não tem', async () => {
			const cliente = await clienteSalvo(CPF_A)
			const lead = Lead.create({ clienteId: cliente.id.value })

			const persistido = await leads.insertOrFind(lead)

			expect(persistido.id.value).toBe(lead.id.value)
		})

		it('devolve o lead que o cliente já tem em vez de estourar', async () => {
			const cliente = await clienteSalvo(CPF_A)
			const primeiro = Lead.create({ clienteId: cliente.id.value })
			await leads.save(primeiro)

			const persistido = await leads.insertOrFind(Lead.create({ clienteId: cliente.id.value }))

			expect(persistido.id.value).toBe(primeiro.id.value)
			expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
		})
	})

	describe('findById com escopo', () => {
		it('CARTEIRA acha o lead do cliente do corretor', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const lead = Lead.create({ clienteId: meu.id.value })
			await leads.save(lead)

			const achado = await leads.findById(lead.id.value, { tipo: 'CARTEIRA', corretorId: CORRETOR_ID })

			expect(achado?.id.value).toBe(lead.id.value)
		})

		it('CARTEIRA não acha o lead de carteira alheia', async () => {
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			const lead = Lead.create({ clienteId: alheio.id.value })
			await leads.save(lead)

			expect(await leads.findById(lead.id.value, { tipo: 'CARTEIRA', corretorId: CORRETOR_ID })).toBeNull()
		})

		it('TODOS acha qualquer um, e NENHUM não acha nenhum', async () => {
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			const lead = Lead.create({ clienteId: alheio.id.value })
			await leads.save(lead)

			expect((await leads.findById(lead.id.value, { tipo: 'TODOS' }))?.id.value).toBe(lead.id.value)
			expect(await leads.findById(lead.id.value, { tipo: 'NENHUM' })).toBeNull()
		})

		it('cliente sem carteira não é de ninguém', async () => {
			const semDono = await clienteSalvo(CPF_A)
			const lead = Lead.create({ clienteId: semDono.id.value })
			await leads.save(lead)

			expect(await leads.findById(lead.id.value, { tipo: 'CARTEIRA', corretorId: CORRETOR_ID })).toBeNull()
		})
	})

	describe('findMany', () => {
		it('CARTEIRA devolve só os leads dos clientes do corretor', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			await leads.save(Lead.create({ clienteId: meu.id.value }))
			await leads.save(Lead.create({ clienteId: alheio.id.value }))

			const encontrados = await leads.findMany({ tipo: 'CARTEIRA', corretorId: CORRETOR_ID }, PAGINA_INTEIRA)

			expect(encontrados).toHaveLength(1)
			expect(encontrados[0]?.clienteId.value).toBe(meu.id.value)
		})

		it('TODOS devolve a fila inteira', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			await leads.save(Lead.create({ clienteId: meu.id.value }))
			await leads.save(Lead.create({ clienteId: alheio.id.value }))

			expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(2)
		})

		it('NENHUM devolve vazio', async () => {
			const cliente = await clienteSalvo(CPF_A, CORRETOR_ID)
			await leads.save(Lead.create({ clienteId: cliente.id.value }))

			expect(await leads.findMany({ tipo: 'NENHUM' }, PAGINA_INTEIRA)).toEqual([])
		})
	})
})

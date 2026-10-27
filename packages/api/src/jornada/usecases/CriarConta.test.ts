import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { CriarConta } from './CriarConta'

const CTX = { clienteId: CLIENTE_ID }

describe('a conta sem senha, na 05K (task 29, frente 4, decisão 6)', () => {
	let bed: TestBed
	let criar: CriarConta
	let clientes: ClienteRepository
	let jornadas: JornadaRepository
	let leads: LeadRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, LEAD_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		criar = bed.resolve(CriarConta)
		clientes = bed.resolve(ClienteRepository)
		jornadas = bed.resolve(JornadaRepository)
		leads = bed.resolve(LeadRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		await semearJornadaEm(EstadoJornada.CONTA_LIBERADA)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const semearJornadaEm = async (estado: EstadoJornada) => {
		const atual = await jornadas.findByClienteId(CLIENTE_ID)
		await jornadas.save(
			Jornada.restore({
				id: atual?.id.value ?? crypto.randomUUID(),
				clienteId: CLIENTE_ID,
				estado,
				documentosEnviados: 0,
			}),
		)
	}
	const codigo = async (p: Promise<unknown>) => ((await p.catch(e => e)) as BaseError<string>).code

	it('grava nome e WhatsApp (sem o DDI) e cria a conta', async () => {
		expect(await criar.execute({ nome: '  Maria da Silva ', whatsapp: '+55 83 99876-5432' }, CTX)).toEqual({
			estado: EstadoJornada.CONTA_CRIADA,
			telaAtual: TelaId.EXPLORAR,
		})
		const c = await clientes.findById(CLIENTE_ID)
		expect([c?.nome, c?.telefone]).toEqual(['Maria da Silva', '83998765432'])
		const [evento] = await eventosDe('criar_conta')
		expect(evento?.dados).toEqual({ repetida: false })
	})

	it('o WhatsApp vai também à cópia do lead do cliente', async () => {
		const lead = Lead.capturar({ nome: 'Maria da Captura', telefone: '83999990000' })
		lead.vincularAoCliente(CLIENTE_ID)
		await leads.save(lead)
		await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)
		expect((await leads.findByClienteId(CLIENTE_ID))?.telefone).toBe('83998765432')
	})

	it('repetido devolve CONTA_CRIADA sem erro e audita a repetição', async () => {
		await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)
		expect((await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)).estado).toBe(
			EstadoJornada.CONTA_CRIADA,
		)
		expect((await eventosDe('criar_conta')).map(e => e.dados)).toEqual([
			{ repetida: false },
			{ repetida: true },
		])
	})

	// task 119 (C-D1): a saída segue a regra do contato; o repetido não grava, e o cadastro sem nome continua sem ele
	it('repetido com o cadastro sem nome nem telefone: CONTA_CRIADA e a tela do contato', async () => {
		await semearJornadaEm(EstadoJornada.CONTA_CRIADA)
		expect(await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)).toEqual({
			estado: EstadoJornada.CONTA_CRIADA,
			telaAtual: TelaId.DADOS_DE_CONTATO,
		})
	})

	it('antes da conta liberada: TRANSICAO_INVALIDA, e nada muda', async () => {
		await semearJornadaEm(EstadoJornada.EM_ANALISE)
		expect(await codigo(criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX))).toBe(
			'TRANSICAO_INVALIDA',
		)
		expect((await clientes.findById(CLIENTE_ID))?.nome).toBeNull()
	})

	it('o WhatsApp de outro lead é recusado, como no "Editar contato", e nada muda', async () => {
		await leads.save(Lead.capturar({ nome: 'Outra Pessoa', telefone: '83998765432' }))
		expect(await codigo(criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX))).toBe(
			'TELEFONE_DE_OUTRO_LEAD',
		)
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.CONTA_LIBERADA)
	})

	it('nome curto demais ou telefone sem dígitos bastantes: entrada inválida', async () => {
		for (const entrada of [
			{ nome: 'M', whatsapp: '83998765432' },
			{ nome: 'Maria', whatsapp: '9876' },
			{ nome: 'x'.repeat(121), whatsapp: '83998765432' },
		]) {
			expect(((await criar.execute(entrada, CTX).catch(e => e)) as Error).name).toBe('ZodError')
		}
	})
})

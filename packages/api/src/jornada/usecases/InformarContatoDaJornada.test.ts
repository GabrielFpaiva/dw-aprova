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
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { InformarContatoDaJornada } from './InformarContatoDaJornada'

const CTX = { clienteId: CLIENTE_ID }

describe('o app grava nome e WhatsApp em qualquer estado da jornada (task 119, C-D2)', () => {
	let bed: TestBed
	let informar: InformarContatoDaJornada
	let clientes: ClienteRepository
	let jornadas: JornadaRepository
	let leads: LeadRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, LEAD_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		informar = bed.resolve(InformarContatoDaJornada)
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

	it('em EM_ANALISE grava no cadastro, e a tela sai da regra do contato', async () => {
		await semearJornadaEm(EstadoJornada.EM_ANALISE)
		const r = await informar.execute({ nome: '  Maria da Silva ', whatsapp: '+55 83 99876-5432' }, CTX)
		expect(r.estado).toBe(EstadoJornada.EM_ANALISE)
		expect(r.telaAtual).not.toBe(TelaId.DADOS_DE_CONTATO)
		const c = await clientes.findById(CLIENTE_ID)
		expect([c?.nome, c?.telefone]).toEqual(['Maria da Silva', '83998765432'])
	})

	it('a tela devolvida é a mesma que o GET /jornada dá com o contato novo', async () => {
		const r = await informar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)
		const cliente = await clientes.findById(CLIENTE_ID)
		const jornada = await jornadas.findByClienteId(CLIENTE_ID)
		expect(cliente?.nome).toBe('Maria')
		expect(r.telaAtual).toBe(jornada?.telaAtual() as TelaId)
	})

	it('o WhatsApp vai também à cópia do lead do cliente', async () => {
		const lead = Lead.capturar({ nome: 'Maria da Captura', telefone: '83999990000' })
		lead.vincularAoCliente(CLIENTE_ID)
		await leads.save(lead)
		await informar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)
		expect((await leads.findByClienteId(CLIENTE_ID))?.telefone).toBe('83998765432')
	})

	it('o telefone de um lead de captura sem cliente: grava no cliente, sem cópia no lead e sem 409 (D-13)', async () => {
		const outro = Lead.capturar({ nome: 'Outra Pessoa', telefone: '83998765432' })
		await leads.save(outro)
		const meu = Lead.capturar({ nome: 'Maria da Captura', telefone: '83999990000' })
		meu.vincularAoCliente(CLIENTE_ID)
		await leads.save(meu)

		const r = await informar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)

		expect(r.telaAtual).not.toBe(TelaId.DADOS_DE_CONTATO)
		expect((await clientes.findById(CLIENTE_ID))?.telefone).toBe('83998765432')
		expect((await leads.findByClienteId(CLIENTE_ID))?.telefone).toBe('83999990000')
	})

	it('sem lead do cliente, o telefone de outro lead também só grava no cadastro', async () => {
		await leads.save(Lead.capturar({ nome: 'Outra Pessoa', telefone: '83998765432' }))
		await informar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)
		expect((await clientes.findById(CLIENTE_ID))?.telefone).toBe('83998765432')
	})

	it('audita contato_informado sem o nome nem o telefone', async () => {
		await informar.execute({ nome: 'Maria da Silva', whatsapp: '83998765432' }, CTX)
		const [evento, ...resto] = await eventosDe('contato_informado')
		expect(resto).toEqual([])
		expect(evento?.dados).toEqual({})
		expect(JSON.stringify(evento)).not.toContain('Maria da Silva')
		expect(JSON.stringify(evento)).not.toContain('83998765432')
	})

	it('repetido com os mesmos dados não muda nada e responde igual', async () => {
		const entrada = { nome: 'Maria', whatsapp: '83998765432' }
		const a = await informar.execute(entrada, CTX)
		expect(await informar.execute(entrada, CTX)).toEqual(a)
	})

	it('nome curto, telefone sem dígitos bastantes ou sem um dos dois: entrada inválida', async () => {
		for (const entrada of [
			{ nome: 'M', whatsapp: '83998765432' },
			{ nome: 'Maria', whatsapp: '9876' },
			{ nome: 'x'.repeat(121), whatsapp: '83998765432' },
			{ nome: 'Maria' },
			{ whatsapp: '83998765432' },
		]) {
			expect((await erroDe(informar.execute(entrada as never, CTX))).name).toBe('ZodError')
		}
		expect((await clientes.findById(CLIENTE_ID))?.nome).toBeNull()
	})

	it('sem cliente com jornada: JORNADA_NAO_ENCONTRADA', async () => {
		await bed.reset()
		expect((await erroDe(informar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX))).code).toBe(
			'JORNADA_NAO_ENCONTRADA',
		)
	})
})

import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, sessaoDoApp } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	eventosDe,
	OUTRO_CORRETOR,
	semearCliente,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, isNull } from 'drizzle-orm'
import { EditarContatoDoCliente } from './EditarContatoDoCliente'

const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO_CORRETOR, email: 'o@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }

describe('EditarContatoDoCliente', () => {
	let bed: TestBed
	let editar: EditarContatoDoCliente

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, IDENTIFICACAO_REGISTRY, LEAD_REGISTRY],
			tables: TABELAS,
		})
		editar = bed.resolve(EditarContatoDoCliente)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		await semearCliente()
		await db.update(cliente).set({ corretorId: CORRETOR_ID }).where(eq(cliente.id, CLIENTE_ID))
		await bed
			.resolve<SessaoRepository>(SessaoRepository)
			.save(SessaoDoApp.abrir(CLIENTE_ID, new Date()).sessao)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const vivas = () => db.select().from(sessaoDoApp).where(isNull(sessaoDoApp.revogadaEm))

	it('o corretor da carteira cadastra o e-mail, e as sessões do app caem', async () => {
		const r = await editar.execute({ id: CLIENTE_ID, email: ' Maria@Gmail.com ' }, corretor)
		expect(r).toEqual({ campos: ['email'], sessoesRevogadas: 1 })
		const [c] = await db.select().from(cliente).where(eq(cliente.id, CLIENTE_ID))
		expect(c?.email).toBe('maria@gmail.com')
		expect(await vivas()).toHaveLength(0)
	})

	it('mudar só o telefone não derruba sessão', async () => {
		const r = await editar.execute({ id: CLIENTE_ID, telefone: '83999998888' }, gerente)
		expect(r).toEqual({ campos: ['telefone'], sessoesRevogadas: 0 })
		expect(await vivas()).toHaveLength(1)
	})

	it('corretor de outra carteira não acha o cliente', async () => {
		const { error: erro } = await tryCatchAsync(() =>
			editar.execute({ id: CLIENTE_ID, email: 'a@b.com' }, outro),
		)
		expect((erro as { code?: string }).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('a auditoria diz os campos, nunca os valores', async () => {
		await editar.execute({ id: CLIENTE_ID, email: 'maria@gmail.com', telefone: '83999998888' }, corretor)
		const [evento] = await eventosDe('editar_contato_do_cliente')
		expect(evento?.dados).toEqual({ campos: ['email', 'telefone'], sessoesRevogadas: 1 })
		expect(JSON.stringify(evento)).not.toContain('maria@gmail.com')
		expect(JSON.stringify(evento)).not.toContain('83999998888')
	})

	describe('o telefone e o lead (decisão de 16/10)', () => {
		const leads = () => bed.resolve<LeadRepository>(LeadRepository)
		const telefoneDoCliente = async () =>
			(await db.select().from(cliente).where(eq(cliente.id, CLIENTE_ID)))[0]?.telefone

		it('o telefone novo vai também à cópia do lead do cliente', async () => {
			const lead = Lead.capturar({ nome: 'Ana da Captura', telefone: '83999990000' })
			lead.vincularAoCliente(CLIENTE_ID)
			await leads().save(lead)

			const r = await editar.execute({ id: CLIENTE_ID, telefone: '(83) 98888-7777' }, corretor)
			expect(r.campos).toEqual(['telefone'])
			expect(await telefoneDoCliente()).toBe('83988887777')
			expect((await leads().findByClienteId(CLIENTE_ID))?.telefone).toBe('83988887777')
		})

		it('o telefone que já está em outro lead é recusado, e nada muda', async () => {
			await leads().save(Lead.capturar({ nome: 'Outra Pessoa', telefone: '83988887777' }))
			const antes = await telefoneDoCliente()

			const { error } = await tryCatchAsync(() =>
				editar.execute({ id: CLIENTE_ID, telefone: '83988887777', email: 'maria@gmail.com' }, corretor),
			)
			expect((error as { code?: string } | null)?.code).toBe('TELEFONE_DE_OUTRO_LEAD')
			expect(await telefoneDoCliente()).toBe(antes)
			expect(await vivas()).toHaveLength(1)
		})

		it('o próprio lead do cliente com o mesmo telefone não conta como outro', async () => {
			const lead = Lead.capturar({ nome: 'Ana da Captura', telefone: '83988887777' })
			lead.vincularAoCliente(CLIENTE_ID)
			await leads().save(lead)

			const r = await editar.execute({ id: CLIENTE_ID, telefone: '83988887777' }, corretor)
			expect(await telefoneDoCliente()).toBe('83988887777')
			expect(r.campos).toEqual(['telefone'])
		})
	})
})

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente, lead, usuario } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	criarVisita,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'

/** O código do erro do banco (o Drizzle embrulha o `pg` em `cause`), ou null se gravou. */
const codigoDe = async (promessa: Promise<unknown>) => {
	try {
		await promessa
	} catch (erro) {
		return (
			(erro as { code?: string }).code ?? (erro as { cause?: { code?: string } }).cause?.code ?? String(erro)
		)
	}
	return null
}

/**
 * Task 118: a carteira (cliente, negociação, interesse, visita) e o responsável do lead da captura aceitam
 * o corretor e a gerente ativos (`exigir_corretor_ativo`, 0038; `exigir_responsavel_ativo`, 0055), e só eles.
 */
describe('carteira de gerente · os triggers de carteira ativa', () => {
	let testBed: TestBed

	beforeAll(async () => {
		testBed = await TestBed.create('integration', { registries: [], tables: TABELAS })
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Cada tabela com carteira, gravando uma linha em nome de `corretorId`. */
	const gravacoes = (): Record<string, (corretorId: string) => Promise<unknown>> => ({
		cliente: corretorId => criarCliente({ corretorId }),
		interesse: async corretorId => {
			const semDono = await criarCliente()
			const emp = await criarEmpreendimento()
			const un = await criarUnidade(emp.id)
			return criarInteresse({ clienteId: semDono.id, unidadeId: un.id, corretorId })
		},
		negociacao: async corretorId => {
			const semDono = await criarCliente()
			const emp = await criarEmpreendimento()
			const un = await criarUnidade(emp.id)
			return criarNegociacao({ clienteId: semDono.id, unidadeId: un.id, corretorId })
		},
		visita: async corretorId => {
			const semDono = await criarCliente()
			const emp = await criarEmpreendimento()
			const un = await criarUnidade(emp.id)
			const interesse = await criarInteresse({ clienteId: semDono.id, unidadeId: un.id })
			return criarVisita({
				interesseId: interesse.id,
				clienteId: semDono.id,
				unidadeId: un.id,
				inicioEm: new Date('2026-11-02T13:00:00Z'),
				corretorId,
			})
		},
		'lead.responsavel_id': corretorId => criarLeadDaCaptura({ responsavelId: corretorId }),
	})

	it('a gerente ativa grava a carteira, em toda tabela', async () => {
		for (const [tabela, gravar] of Object.entries(gravacoes())) {
			expect([tabela, await codigoDe(gravar(ADMIN_ID))]).toEqual([tabela, null])
		}
	})

	it('a gerente ativa também recebe a carteira por UPDATE, no cliente e no lead', async () => {
		const semDono = await criarCliente()
		expect(
			await codigoDe(db.update(cliente).set({ corretorId: ADMIN_ID }).where(eq(cliente.id, semDono.id))),
		).toBeNull()

		const capturado = await criarLeadDaCaptura()
		expect(
			await codigoDe(db.update(lead).set({ responsavelId: ADMIN_ID }).where(eq(lead.id, capturado.id))),
		).toBeNull()
	})

	it('a gerente inativa é recusada com 23514, em toda tabela', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, ADMIN_ID))
		for (const [tabela, gravar] of Object.entries(gravacoes())) {
			expect([tabela, await codigoDe(gravar(ADMIN_ID))]).toEqual([tabela, '23514'])
		}
	})

	it('o correspondente é recusado com 23514, em toda tabela', async () => {
		for (const [tabela, gravar] of Object.entries(gravacoes())) {
			expect([tabela, await codigoDe(gravar(CORRESPONDENTE_ID))]).toEqual([tabela, '23514'])
		}
	})

	it('o financeiro ativo é recusado com 23514, em toda tabela', async () => {
		await db.update(usuario).set({ papel: Papel.FINANCEIRO }).where(eq(usuario.id, CORRESPONDENTE_ID))
		for (const [tabela, gravar] of Object.entries(gravacoes())) {
			expect([tabela, await codigoDe(gravar(CORRESPONDENTE_ID))]).toEqual([tabela, '23514'])
		}
	})
})

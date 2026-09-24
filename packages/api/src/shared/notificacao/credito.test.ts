import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { gravarEventos } from '@shared/auditoria/gravar'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente, notificacao, usuario } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { ADMIN_ID, CORRETOR_ID, semearEquipeCompleta, TABELAS, truncar } from '@test/support'
import { eq } from 'drizzle-orm'

const CLIENTE = crypto.randomUUID()

async function aplicar(dados: Record<string, unknown>, ctx: ExecutionContext) {
	await db.transaction(tx =>
		gravarEventos(
			[
				{
					acao: 'aplicar_resultado_de_credito',
					entidade: 'jornada',
					entidadeId: crypto.randomUUID(),
					clienteId: CLIENTE,
					dados,
				},
			],
			ctx,
			true,
			tx,
		),
	)
	return db.select().from(notificacao)
}

const bloqueio = { resultado: 'BLOQUEADO', reconsulta: false, aplicado: true, leadId: crypto.randomUUID() }
const sistema: ExecutionContext = { sistema: true }
const doApp: ExecutionContext = { clienteId: CLIENTE }
const doHub: ExecutionContext = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

describe('aviso da consulta de crédito', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await db
			.insert(cliente)
			.values({ id: CLIENTE, cpf: '52998224725', nome: 'Jéssica Oliveira', corretorId: CORRETOR_ID })
	})
	afterAll(() => truncar(TABELAS))

	it('bloqueio vindo do app avisa o corretor do cliente', async () => {
		const [aviso] = await aplicar(bloqueio, doApp)
		expect(aviso).toMatchObject({ destinatarioId: CORRETOR_ID, tipo: 'CONSULTA_DE_CREDITO' })
		expect(aviso?.descricao).toContain('Jéssica Oliveira')
	})

	it('bloqueio no Hub não avisa: quem cadastrou está na tela', async () => {
		expect(await aplicar(bloqueio, doHub)).toHaveLength(0)
	})

	it('reconsulta resolvida avisa, liberada ou bloqueada', async () => {
		const [liberada] = await aplicar(
			{ ...bloqueio, resultado: 'LIBERADO', leadId: null, reconsulta: true },
			sistema,
		)
		expect(liberada?.titulo).toBe('Consulta de crédito liberada')
	})

	it('liberação na primeira tentativa e resultado não aplicado não avisam', async () => {
		expect(await aplicar({ ...bloqueio, resultado: 'LIBERADO', leadId: null }, doApp)).toHaveLength(0)
		expect(await aplicar({ ...bloqueio, aplicado: false }, sistema)).toHaveLength(0)
		expect(
			await aplicar({ resultado: 'FALHOU', reconsulta: true, aplicado: false, leadId: null }, sistema),
		).toHaveLength(0)
	})

	it('corretor inativo passa o aviso aos administradores', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
		const avisos = await aplicar(bloqueio, sistema)
		expect(avisos.map(a => a.destinatarioId)).toContain(ADMIN_ID)
	})
})

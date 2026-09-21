import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TABELAS, truncar } from '@test/support'
import { eq } from 'drizzle-orm'

/** O ERRCODE que o trigger `bloquear_alteracao_append_only` levanta (migration 0010). */
const APPEND_ONLY = 'DW001'

/** O Drizzle embrulha o erro do driver; o `code` fica na corrente de `cause`. */
function codigoPostgres(erro: unknown): unknown {
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const { code, cause } = atual as { code?: unknown; cause?: unknown }
		if (typeof code === 'string') return code
		if (cause === atual) break
		atual = cause
	}
	return undefined
}

const evento = () => ({
	id: randomUUID(),
	acao: 'liberar_continuacao',
	autorTipo: 'USUARIO' as const,
	autorId: randomUUID(),
	autorNome: 'Corretora Teste',
	autorPapel: 'CORRETOR',
	entidade: 'lead',
	entidadeId: randomUUID(),
	clienteId: randomUUID(),
	dados: { motivo: 'quitou a dívida' },
})

/**
 * A API conecta como `postgres`, a dona da tabela, e dono ignora `REVOKE`. Estes testes rodam
 * com essa mesma role: se passam, o trigger é o que barra — que é a garantia que a auditoria
 * precisa, e não o código estar certo.
 */
describe('evento_auditoria · append-only', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('aceita inserir', async () => {
		const linha = evento()
		await db.insert(eventoAuditoria).values(linha)

		const [gravado] = await db.select().from(eventoAuditoria).where(eq(eventoAuditoria.id, linha.id))
		expect(gravado?.dados).toEqual({ motivo: 'quitou a dívida' })
		expect(gravado?.em).toBeInstanceOf(Date)
	})

	it('recusa UPDATE, inclusive para a role dona da tabela', async () => {
		const linha = evento()
		await db.insert(eventoAuditoria).values(linha)

		const { error } = await tryCatchAsync(() =>
			db.update(eventoAuditoria).set({ acao: 'outra' }).where(eq(eventoAuditoria.id, linha.id)),
		)

		expect(codigoPostgres(error)).toBe(APPEND_ONLY)
	})

	it('recusa DELETE, inclusive para a role dona da tabela', async () => {
		const linha = evento()
		await db.insert(eventoAuditoria).values(linha)

		const { error } = await tryCatchAsync(() =>
			db.delete(eventoAuditoria).where(eq(eventoAuditoria.id, linha.id)),
		)

		expect(codigoPostgres(error)).toBe(APPEND_ONLY)
	})

	it('aceita evento de sistema, sem autor nem cliente', async () => {
		const linha = {
			...evento(),
			autorTipo: 'SISTEMA' as const,
			autorId: null,
			autorNome: null,
			autorPapel: null,
			clienteId: null,
		}
		await db.insert(eventoAuditoria).values(linha)

		const [gravado] = await db.select().from(eventoAuditoria).where(eq(eventoAuditoria.id, linha.id))
		expect(gravado?.autorTipo).toBe('SISTEMA')
	})
})

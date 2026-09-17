import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db, pool } from '@shared/db/drizzle'
import { documento, eventoDocumento } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	NEGOCIACAO_ID,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

const linha = (parcial: Partial<typeof documento.$inferInsert> = {}) => ({
	id: randomUUID(),
	clienteId: CLIENTE_ID,
	negociacaoId: NEGOCIACAO_ID,
	tipo: 'COMPROVANTE_RESIDENCIA' as const,
	origem: 'WHATSAPP' as const,
	situacao: 'AGUARDANDO_REVISAO' as const,
	nomeArquivo: 'comprovante.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1000,
	tentativa: 1,
	anexadoPor: CORRETOR_ID,
	enviadoEm: new Date(),
	...parcial,
})

/**
 * Percorre a mesma corrente de `cause` que `ehViolacaoDeUnicidade` documenta — o Drizzle
 * embrulha o erro do driver, e `code` não está na superfície do `DrizzleQueryError`.
 */
function codigoPostgres(erro: unknown): unknown {
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const { code, cause } = atual as { code?: unknown; cause?: unknown }
		if (typeof code === 'string') return code
		if (cause === atual) break
		atual = cause
	}
	return undefined
}

describe('documento · constraints', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE, { numero: '101' })
		await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('recusa dois documentos vivos do mesmo tipo na mesma negociação', async () => {
		await db.insert(documento).values(linha())

		const { error } = await tryCatchAsync(() => db.insert(documento).values(linha()))

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.DOCUMENTO_TIPO_VIVO_UNICO)).toBe(true)
	})

	it('aceita o reenvio depois da devolução — o devolvido não ocupa a vaga', async () => {
		await db.insert(documento).values(linha({ situacao: 'DEVOLVIDO', motivoDevolucao: 'ilegível' }))
		await db.insert(documento).values(linha({ tentativa: 2 }))

		const linhas = await db.select().from(documento)
		expect(linhas).toHaveLength(2)
	})

	/**
	 * O onboarding pede QUATRO contracheques — quatro documentos do mesmo tipo, sem
	 * negociação. O índice único não pode valer aqui, e é por isso que ele carrega
	 * `negociacao_id is not null`. Sem este teste o erro só apareceria no app, no segundo
	 * contracheque do primeiro cliente.
	 */
	it('aceita quatro documentos do mesmo tipo quando não há negociação', async () => {
		for (let i = 0; i < 4; i++) {
			await db
				.insert(documento)
				.values(linha({ negociacaoId: null, tipo: 'CONTRACHEQUE', origem: 'APP', anexadoPor: null }))
		}

		const linhas = await db.select().from(documento)
		expect(linhas).toHaveLength(4)
	})

	/**
	 * Append-only não é promessa de comentário: o port não tem `atualizar` nem `apagar`, e o
	 * `REVOKE` da migration 0010 recusa os dois para `authenticated`, `anon` e `service_role`
	 * — as roles que o PostgREST/Studio usam por trás da chave publicável e da service role
	 * key, o caminho que contorna o usecase.
	 *
	 * A conexão de teste (como a da própria API) autentica como `postgres`, dono do schema, e
	 * o dono nunca é atingido por um `REVOKE` que não o nomeia — por isso o teste troca de
	 * role dentro da mesma sessão, com `SET ROLE`, para exercer a mesma restrição que o
	 * PostgREST teria. A troca fica isolada numa conexão dedicada, revertida e devolvida ao
	 * pool antes de terminar.
	 */
	it('evento_documento recusa UPDATE e DELETE para as roles do PostgREST', async () => {
		const documentoId = randomUUID()
		await db.insert(documento).values(linha({ id: documentoId }))
		await db.insert(eventoDocumento).values({
			id: randomUUID(),
			documentoId,
			usuarioId: CORRETOR_ID,
			acao: 'ABERTURA',
		})

		const client = await pool.connect()
		try {
			await client.query('set role service_role')

			const aoAtualizar = await client
				.query(`update evento_documento set acao = 'DOWNLOAD'`)
				.then(() => null)
				.catch((e: unknown) => e)
			const aoApagar = await client
				.query('delete from evento_documento')
				.then(() => null)
				.catch((e: unknown) => e)

			expect(codigoPostgres(aoAtualizar)).toBe('42501')
			expect(codigoPostgres(aoApagar)).toBe('42501')
		} finally {
			await client.query('reset role')
			client.release()
		}
	})
})

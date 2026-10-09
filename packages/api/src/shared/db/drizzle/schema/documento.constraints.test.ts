import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import {
	acessoDocumento,
	documento,
	documentoPersonalizado,
	eventoDocumento,
} from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	NEGOCIACAO_ID,
	OUTRO_CORRETOR,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import { eq } from 'drizzle-orm'

/** O ERRCODE que o trigger `bloquear_alteracao_append_only` levanta (migration 0010). */
const APPEND_ONLY = 'DW001'

/** O ERRCODE padrão do Postgres para violação de `CHECK`. */
const CHECK_VIOLATION = '23514'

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

	/** Task 89: o documento personalizado — uma negociação tem quantos quiser, um vivo por vaga. */
	describe('documento personalizado', () => {
		const vaga = async (nome = 'Declaração do empregador') => {
			const id = randomUUID()
			await db.insert(documentoPersonalizado).values({
				id,
				clienteId: CLIENTE_ID,
				negociacaoId: NEGOCIACAO_ID,
				nome,
				descricao: 'Com o salário de setembro',
				criadoPor: CORRETOR_ID,
			})
			return { id, nome }
		}
		const doVaga = (v: { id: string; nome: string }) =>
			linha({
				tipo: 'PERSONALIZADO',
				personalizadoId: v.id,
				nomePersonalizado: v.nome,
				descricaoPersonalizada: 'Com o salário de setembro',
			})

		it('dois personalizados vivos na mesma negociação, em vagas diferentes', async () => {
			await db.insert(documento).values(doVaga(await vaga()))
			const outra = await vaga('Outro')
			const { error } = await tryCatchAsync(() => db.insert(documento).values(doVaga(outra)))

			expect(error).toBeNull()
		})

		it('a mesma vaga recusa um segundo vivo', async () => {
			const v = await vaga()
			await db.insert(documento).values(doVaga(v))
			const { error } = await tryCatchAsync(() => db.insert(documento).values(doVaga(v)))

			expect(ehViolacaoDeUnicidade(error, CONSTRAINT.DOCUMENTO_PERSONALIZADO_VIVO_UNICO)).toBe(true)
		})

		it('a vaga sem a cópia do nome, ou o nome sem a vaga, não entra', async () => {
			const v = await vaga()
			const semNome = await tryCatchAsync(() =>
				db.insert(documento).values({ ...doVaga(v), nomePersonalizado: null }),
			)
			const semVaga = await tryCatchAsync(() =>
				db.insert(documento).values(linha({ nomePersonalizado: 'Solto', descricaoPersonalizada: 'Solta' })),
			)

			expect(codigoPostgres(semNome.error)).toBe(CHECK_VIOLATION)
			expect(codigoPostgres(semVaga.error)).toBe(CHECK_VIOLATION)
		})

		it('nome em branco não abre vaga', async () => {
			const { error } = await tryCatchAsync(() => vaga('   '))

			expect(codigoPostgres(error)).toBe(CHECK_VIOLATION)
		})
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
	 * Append-only não é promessa de comentário, nem só do `REVOKE` — esse alcança apenas as
	 * roles do PostgREST (`authenticated`, `anon`, `service_role`), e a conexão de teste,
	 * como a da própria API, autentica como `postgres`, dona da tabela. Gerente ignora
	 * `GRANT`/`REVOKE`. Quem barra a escrita, dono incluído, é o trigger
	 * `evento_documento_append_only` da migration 0010 — por isso o teste usa a conexão comum
	 * `db`, sem trocar de role, e ainda assim vê a recusa.
	 */
	it('evento_documento recusa UPDATE e DELETE mesmo para o dono da tabela', async () => {
		const documentoId = randomUUID()
		await db.insert(documento).values(linha({ id: documentoId }))
		await db.insert(eventoDocumento).values({
			id: randomUUID(),
			documentoId,
			usuarioId: CORRETOR_ID,
			acao: 'ABERTURA',
		})

		const { error: aoAtualizar } = await tryCatchAsync(() =>
			db.update(eventoDocumento).set({ acao: 'DOWNLOAD' }),
		)
		const { error: aoApagar } = await tryCatchAsync(() => db.delete(eventoDocumento))

		expect(codigoPostgres(aoAtualizar)).toBe(APPEND_ONLY)
		expect(codigoPostgres(aoApagar)).toBe(APPEND_ONLY)
	})

	/**
	 * `evento_documento_finalidade_consistente` — a metade do CHECK que cobre `DOWNLOAD`.
	 * A finalidade é obrigatória nele; só `ABERTURA` pode ficar nula.
	 */
	it('recusa DOWNLOAD sem finalidade', async () => {
		const documentoId = randomUUID()
		await db.insert(documento).values(linha({ id: documentoId }))

		const { error } = await tryCatchAsync(() =>
			db.insert(eventoDocumento).values({
				id: randomUUID(),
				documentoId,
				usuarioId: CORRETOR_ID,
				acao: 'DOWNLOAD',
				finalidade: null,
			}),
		)

		expect(codigoPostgres(error)).toBe(CHECK_VIOLATION)
	})

	/** A outra metade: `OUTRO` sem descrição é a mesma pergunta sem resposta escrita. */
	it('recusa finalidade OUTRO sem descrição', async () => {
		const documentoId = randomUUID()
		await db.insert(documento).values(linha({ id: documentoId }))

		const { error } = await tryCatchAsync(() =>
			db.insert(eventoDocumento).values({
				id: randomUUID(),
				documentoId,
				usuarioId: CORRETOR_ID,
				acao: 'DOWNLOAD',
				finalidade: 'OUTRO',
				descricao: null,
			}),
		)

		expect(codigoPostgres(error)).toBe(CHECK_VIOLATION)
	})

	/**
	 * O CHECK não é só recusa: `ENVIAR_CAIXA` e `ANEXAR_EXIGENCIA` dispensam descrição, e é
	 * isso que este teste prova aceito — sem ele, os dois testes acima poderiam estar
	 * recusando tudo, e não exatamente a combinação errada.
	 */
	it('aceita DOWNLOAD com finalidade que não exige descrição', async () => {
		const documentoId = randomUUID()
		await db.insert(documento).values(linha({ id: documentoId }))

		await db.insert(eventoDocumento).values({
			id: randomUUID(),
			documentoId,
			usuarioId: CORRETOR_ID,
			acao: 'DOWNLOAD',
			finalidade: 'ENVIAR_CAIXA',
		})

		const linhas = await db.select().from(eventoDocumento).where(eq(eventoDocumento.documentoId, documentoId))
		expect(linhas).toHaveLength(1)
	})

	/** O mesmo trigger, na mesma migration, sobre `acesso_documento`. */
	it('acesso_documento recusa UPDATE e DELETE mesmo para o dono da tabela', async () => {
		await db.insert(acessoDocumento).values({
			id: randomUUID(),
			negociacaoId: NEGOCIACAO_ID,
			concedidoA: OUTRO_CORRETOR,
			concedidoPor: CORRETOR_ID,
			motivo: 'prazo de 30 dias já vencido, corretor precisa revisar de novo',
			expiraEm: new Date(Date.now() + 24 * 60 * 60 * 1000),
		})

		const { error: aoAtualizar } = await tryCatchAsync(() =>
			db.update(acessoDocumento).set({ motivo: 'outro motivo' }),
		)
		const { error: aoApagar } = await tryCatchAsync(() => db.delete(acessoDocumento))

		expect(codigoPostgres(aoAtualizar)).toBe(APPEND_ONLY)
		expect(codigoPostgres(aoApagar)).toBe(APPEND_ONLY)
	})
})

import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { ProcessoCaixa, Simulacao } from '@financiamento/entities'
import { EtapaProcesso } from '@financiamento/enums'
import { db } from '@shared/db/drizzle'
import { ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { correspondente, prepararFinanciamento, valores } from '@test/support/financiamento'
import { eq, sql } from 'drizzle-orm'
import { processoCaixa, retornoCaixa, simulacao } from './financiamento'

describe('financiamento · constraints no Postgres', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>, p: ProcessoCaixa
	beforeEach(async () => {
		env = await prepararFinanciamento()
		p = ProcessoCaixa.criar({ negociacaoId: env.n.id.value, abertoPor: correspondente.usuario.id })
		await db.insert(processoCaixa).values(p.toProps())
	})
	afterEach(async () => env.bed.destroy())
	it('o índice parcial recusa dois vivos e aceita outra tentativa depois de cada terminal', async () => {
		const novo = () => ({ ...p.toProps(), id: crypto.randomUUID() })
		const { error } = await tryCatchAsync(() => db.insert(processoCaixa).values(novo()))
		expect(ehViolacaoDeUnicidade(error, 'processo_caixa_negociacao_vivo_unico')).toBe(true)
		for (const etapa of [
			EtapaProcesso.RECUSADO,
			EtapaProcesso.CONTRATO_ASSINADO,
			EtapaProcesso.DESISTENCIA,
		]) {
			await db.update(processoCaixa).set({ etapa, encerradoEm: new Date() })
			await db.insert(processoCaixa).values(novo())
		}
	})
	it('desistência sem data de encerramento fere o CHECK, como os outros terminais', async () => {
		const { error } = await tryCatchAsync(() =>
			db
				.update(processoCaixa)
				.set({ etapa: EtapaProcesso.DESISTENCIA })
				.where(eq(processoCaixa.id, p.id.value)),
		)
		expect((error as { cause: { constraint: string } }).cause.constraint).toBe(
			'processo_caixa_encerramento_check',
		)
	})
	it('o protocolo não pode se repetir nem em processos encerrados; nulos podem', async () => {
		await db
			.update(processoCaixa)
			.set({ etapa: EtapaProcesso.RECUSADO, encerradoEm: new Date(), protocolo: 'CAIXA-123' })
			.where(eq(processoCaixa.id, p.id.value))
		const { error } = await tryCatchAsync(() =>
			db.insert(processoCaixa).values({ ...p.toProps(), id: crypto.randomUUID(), protocolo: 'CAIXA-123' }),
		)
		expect(ehViolacaoDeUnicidade(error, 'processo_caixa_protocolo_unico')).toBe(true)
		await db.insert(processoCaixa).values({ ...p.toProps(), id: crypto.randomUUID() })
	})
	for (const tipo of ['APROVACAO', 'RECUSA', 'CONTRATO_EMITIDO'] as const)
		it(`check impede resolução de ${tipo}`, async () => {
			const { error } = await tryCatchAsync(() =>
				db.insert(retornoCaixa).values({
					id: crypto.randomUUID(),
					processoId: p.id.value,
					tipo,
					descricao: 'Resposta',
					recebidoEm: new Date(),
					registradoPor: correspondente.usuario.id,
					resolvidoEm: new Date(),
					resolvidoPor: correspondente.usuario.id,
				}),
			)
			expect((error as { cause: { constraint: string } }).cause.constraint).toBe(
				'retorno_caixa_resolucao_check',
			)
		})
	it('carimbos de resolução devem vir juntos', async () => {
		for (const dados of [{ resolvidoEm: new Date() }, { resolvidoPor: correspondente.usuario.id }]) {
			const { error } = await tryCatchAsync(() =>
				db.insert(retornoCaixa).values({
					id: crypto.randomUUID(),
					processoId: p.id.value,
					tipo: 'EXIGENCIA',
					descricao: 'Resposta',
					recebidoEm: new Date(),
					registradoPor: correspondente.usuario.id,
					...dados,
				}),
			)
			expect((error as { cause: { constraint: string } }).cause.constraint).toBe(
				'retorno_caixa_resolucao_check',
			)
		}
	})
	it('valores inválidos também são recusados fora da entidade', async () => {
		const s = Simulacao.criar({
			...valores,
			processoId: p.id.value,
			registradaPor: correspondente.usuario.id,
		})
		const { error } = await tryCatchAsync(() =>
			db.insert(simulacao).values({ ...s.toProps(), prazoMeses: 421 }),
		)
		expect((error as { cause: { constraint: string } }).cause.constraint).toBe('simulacao_valores_check')
	})
	it('as três tabelas têm RLS', async () => {
		const result = await db.execute(
			// O Postgres de teste é compartilhado: cada worktree tem o seu schema com as mesmas tabelas.
			sql`select c.relname, c.relrowsecurity from pg_class c
				join pg_namespace n on n.oid = c.relnamespace
				where n.nspname = current_schema()
					and c.relname in ('processo_caixa','simulacao','retorno_caixa')`,
		)
		expect(result.rows).toHaveLength(3)
		expect(result.rows.every(r => r.relrowsecurity)).toBe(true)
	})
})

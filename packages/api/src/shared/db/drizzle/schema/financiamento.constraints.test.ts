import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { ProcessoCaixa, Simulacao } from '@financiamento/entities'
import { EtapaProcesso } from '@financiamento/enums'
import { paraLinha } from '@financiamento/repositories'
import { db } from '@shared/db/drizzle'
import { ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { correspondente, pdfDoProcesso, prepararFinanciamento, valores } from '@test/support/financiamento'
import { eq, sql } from 'drizzle-orm'
import { processoCaixa, retornoCaixa, simulacao, simulacaoProponente } from './financiamento'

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
		for (const etapa of [EtapaProcesso.CANCELADO, EtapaProcesso.CONFORME, EtapaProcesso.CANCELADO]) {
			await db.update(processoCaixa).set({ etapa, encerradoEm: new Date() })
			await db.insert(processoCaixa).values(novo())
		}
	})
	it('desistência sem data de encerramento fere o CHECK, como os outros terminais', async () => {
		const { error } = await tryCatchAsync(() =>
			db
				.update(processoCaixa)
				.set({ etapa: EtapaProcesso.CANCELADO })
				.where(eq(processoCaixa.id, p.id.value)),
		)
		expect((error as { cause: { constraint: string } }).cause.constraint).toBe(
			'processo_caixa_encerramento_check',
		)
	})
	it('o protocolo não pode se repetir nem em processos encerrados; nulos podem', async () => {
		await db
			.update(processoCaixa)
			.set({ etapa: EtapaProcesso.CANCELADO, encerradoEm: new Date(), protocolo: 'CAIXA-123' })
			.where(eq(processoCaixa.id, p.id.value))
		const { error } = await tryCatchAsync(() =>
			db.insert(processoCaixa).values({ ...p.toProps(), id: crypto.randomUUID(), protocolo: 'CAIXA-123' }),
		)
		expect(ehViolacaoDeUnicidade(error, 'processo_caixa_protocolo_unico')).toBe(true)
		await db.insert(processoCaixa).values({ ...p.toProps(), id: crypto.randomUUID() })
	})
	for (const tipo of ['CONFORMIDADE', 'INCONFORMIDADE'] as const)
		it(`check impede resolução de ${tipo} sem pendência`, async () => {
			const { error } = await tryCatchAsync(() =>
				db.insert(retornoCaixa).values({
					id: crypto.randomUUID(),
					processoId: p.id.value,
					tipo,
					abrePendencia: false,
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
					tipo: 'INCONFORMIDADE',
					abrePendencia: true,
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
			pdf: pdfDoProcesso(p.id.value),
		})
		const { error } = await tryCatchAsync(() =>
			db.insert(simulacao).values({ ...paraLinha(s), prazoMeses: 421 }),
		)
		expect((error as { cause: { constraint: string } }).cause.constraint).toBe('simulacao_valores_check')
	})
	describe('os campos do PDF', () => {
		const nova = () =>
			Simulacao.criar({
				...valores,
				processoId: p.id.value,
				registradaPor: correspondente.usuario.id,
				pdf: pdfDoProcesso(p.id.value),
			})
		const constraintDe = (error: unknown) => (error as { cause: { constraint: string } }).cause.constraint
		for (const [campo, valor, constraint] of [
			['cotaMaximaPct', '101.00', 'simulacao_campos_do_pdf_check'],
			['descontoJurosPct', '-1.00', 'simulacao_campos_do_pdf_check'],
			['carenciaMeses', -1, 'simulacao_campos_do_pdf_check'],
			['itemProduto', ' com espaço ', 'simulacao_textos_check'],
			['cidade', 'x'.repeat(121), 'simulacao_textos_check'],
			['servidorPublico', null, 'simulacao_perguntas_check'],
			['pdfTipo', null, 'simulacao_pdf_check'],
			[
				'pdfChave',
				`simulacao/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`,
				'simulacao_pdf_do_processo',
			],
		] as const)
			it(`recusa ${campo}=${JSON.stringify(valor)} (${constraint})`, async () => {
				const { error } = await tryCatchAsync(() =>
					db.insert(simulacao).values({ ...paraLinha(nova()), [campo]: valor }),
				)
				expect(constraintDe(error)).toBe(constraint)
			})
		it('uma chave de PDF, uma simulação', async () => {
			const a = paraLinha(nova())
			await db.insert(simulacao).values(a)
			const { error } = await tryCatchAsync(() =>
				db.insert(simulacao).values({ ...paraLinha(nova()), pdfChave: a.pdfChave }),
			)
			expect(ehViolacaoDeUnicidade(error, 'simulacao_pdf_chave_unico')).toBe(true)
		})
		it('proponente: participação acima de zero e até 100, renda não negativa, ordem única', async () => {
			const s = nova()
			await db.insert(simulacao).values(paraLinha(s))
			const proponente = {
				simulacaoId: s.id.value,
				ordem: 1,
				nascimento: '1990-01-01',
				renda: '1000.00',
				participacaoPct: '50.00',
			}
			for (const errado of [
				{ participacaoPct: '0.00' },
				{ participacaoPct: '100.01' },
				{ renda: '-1.00' },
				{ ordem: 0 },
			]) {
				const { error } = await tryCatchAsync(() =>
					db.insert(simulacaoProponente).values({ ...proponente, ...errado }),
				)
				expect(constraintDe(error)).toBe('simulacao_proponente_check')
			}
			await db.insert(simulacaoProponente).values(proponente)
			const { error } = await tryCatchAsync(() => db.insert(simulacaoProponente).values(proponente))
			expect(ehViolacaoDeUnicidade(error, 'simulacao_proponente_simulacao_id_ordem_pk')).toBe(true)
			await db.delete(simulacao).where(eq(simulacao.id, s.id.value))
			expect(await db.select().from(simulacaoProponente)).toHaveLength(0)
		})
		it('a simulação antiga, sem nada do PDF, continua cabendo', async () => {
			const antiga = Simulacao.restore({ ...nova().toProps(), ...Simulacao.SEM_CAMPOS_DO_PDF })
			await db.insert(simulacao).values(paraLinha(antiga))
		})
	})
	it('as quatro tabelas têm RLS', async () => {
		const result = await db.execute(
			// O Postgres de teste é compartilhado: cada worktree tem o seu schema com as mesmas tabelas.
			sql`select c.relname, c.relrowsecurity from pg_class c
				join pg_namespace n on n.oid = c.relnamespace
				where n.nspname = current_schema()
					and c.relname in ('processo_caixa','simulacao','retorno_caixa','simulacao_proponente')`,
		)
		expect(result.rows).toHaveLength(4)
		expect(result.rows.every(r => r.relrowsecurity)).toBe(true)
	})
})

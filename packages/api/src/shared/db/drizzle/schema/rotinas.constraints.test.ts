import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, regraOperacional } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TABELAS, truncar } from '@test/support'
import { sql } from 'drizzle-orm'

const sinal = (acao: string, entidadeId: string, desde: string) => ({
	id: randomUUID(),
	acao,
	autorTipo: 'SISTEMA' as const,
	entidade: 'processo_caixa',
	entidadeId,
	dados: { desde, dias: 10 },
})

describe('rotinas · constraints', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('recusa o segundo sinal da mesma parada', async () => {
		const processo = randomUUID()
		await db
			.insert(eventoAuditoria)
			.values(sinal('sinalizar_processo_parado', processo, '2026-09-01T10:00:00.000Z'))

		const { error } = await tryCatchAsync(() =>
			db
				.insert(eventoAuditoria)
				.values(sinal('sinalizar_processo_parado', processo, '2026-09-01T10:00:00.000Z')),
		)

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.EVENTO_SINAL_UNICO)).toBe(true)
	})

	it('aceita o sinal de uma nova parada da mesma entidade', async () => {
		const processo = randomUUID()
		await db
			.insert(eventoAuditoria)
			.values(sinal('sinalizar_processo_parado', processo, '2026-09-01T10:00:00.000Z'))
		await db
			.insert(eventoAuditoria)
			.values(sinal('sinalizar_processo_parado', processo, '2026-09-15T10:00:00.000Z'))

		expect(await db.select().from(eventoAuditoria)).toHaveLength(2)
	})

	it('o índice vale só para os sinais: outra ação com o mesmo "desde" passa', async () => {
		const entidade = randomUUID()
		await db.insert(eventoAuditoria).values(sinal('registrar_retorno', entidade, '2026-09-01T10:00:00.000Z'))
		await db.insert(eventoAuditoria).values(sinal('registrar_retorno', entidade, '2026-09-01T10:00:00.000Z'))

		expect(await db.select().from(eventoAuditoria)).toHaveLength(2)
	})

	it('regra_operacional tem uma linha só', async () => {
		const { error } = await tryCatchAsync(() => db.insert(regraOperacional).values({ id: 2 }))
		expect(error).toBeTruthy()
	})

	/**
	 * A frequência faz parte do contrato, não é detalhe: o aviso de visita tem hora marcada, e
	 * pendurá-lo na diária faria o corte de seis horas do consumidor descartar quase tudo.
	 */
	it('o pg_cron tem os três jobs, no horário da spec', async () => {
		const jobs = await db.execute<{ jobname: string; schedule: string }>(
			sql`select jobname, schedule from cron.job where jobname like 'dw-%' order by jobname`,
		)
		expect(jobs.rows).toEqual([
			{ jobname: 'dw-lembretes-de-visita', schedule: '*/10 * * * *' },
			{ jobname: 'dw-reenvio-de-emails', schedule: '*/15 * * * *' },
			{ jobname: 'dw-rotina-diaria', schedule: '0 11 * * *' },
		])
	})
})

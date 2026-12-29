import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { distribuicaoDeLeads, eventoAuditoria, regraOperacional } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { TETO_DE_ARQUIVO_MB } from '@shared/storage/LimitesDocumento'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { soCom, TABELAS, truncar } from '@test/support'
import { sql } from 'drizzle-orm'

const cron = await soCom('pg_cron', import.meta.path)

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

	it('regra_operacional recusa prazo fora de 1 a 365 dias, em todas as colunas de prazo', async () => {
		for (const coluna of [
			'leadSemContatoDias',
			'processoParadoDias',
			'clienteSemContatoDias',
			'acessoAposFimDias',
		] as const) {
			for (const valor of [0, 366]) {
				await truncar(['regra_operacional'])
				const { error } = await tryCatchAsync(() => db.insert(regraOperacional).values({ [coluna]: valor }))
				expect({ coluna, valor, recusou: Boolean(error) }).toEqual({ coluna, valor, recusou: true })
			}
		}
	})

	/** O tamanho por arquivo tem outro intervalo: 1 MB até o teto do Storage de produção. */
	it('regra_operacional recusa tamanho de arquivo fora de 1 MB ao teto, e aceita os extremos', async () => {
		for (const valor of [0, TETO_DE_ARQUIVO_MB + 1]) {
			await truncar(['regra_operacional'])
			const { error } = await tryCatchAsync(() =>
				db.insert(regraOperacional).values({ tamanhoMaximoMb: valor }),
			)
			expect({ valor, recusou: Boolean(error) }).toEqual({ valor, recusou: true })
		}
		for (const valor of [1, TETO_DE_ARQUIVO_MB]) {
			await truncar(['regra_operacional'])
			const { error } = await tryCatchAsync(() =>
				db.insert(regraOperacional).values({ tamanhoMaximoMb: valor }),
			)
			expect({ valor, recusou: Boolean(error) }).toEqual({ valor, recusou: false })
		}
		await truncar(['regra_operacional'])
	})

	it('regra_operacional recusa percentual de comissão fora de 0,01 a 100, e aceita nulo e os extremos (task 70)', async () => {
		for (const [valor, recusa] of [
			['0', true],
			['100.01', true],
			['0.01', false],
			['100', false],
			[null, false],
		] as const) {
			await truncar(['regra_operacional'])
			const { error } = await tryCatchAsync(() =>
				db.insert(regraOperacional).values({ comissaoPercentual: valor }),
			)
			expect({ valor, recusou: Boolean(error) }).toEqual({ valor, recusou: recusa })
		}
		await truncar(['regra_operacional'])
	})

	it('regra_operacional aceita os extremos 1 e 365, e nasce com os padrões do pen', async () => {
		await db.insert(regraOperacional).values({ leadSemContatoDias: 1, processoParadoDias: 365 })
		await truncar(['regra_operacional'])
		await db.insert(regraOperacional).values({})
		const [linha] = await db.select().from(regraOperacional)
		expect(linha).toMatchObject({
			leadSemContatoDias: 2,
			processoParadoDias: 10,
			clienteSemContatoDias: 7,
			atualizadaPor: null,
		})
	})

	/**
	 * A frequência faz parte do contrato, não é detalhe: o aviso de visita tem hora marcada, e
	 * pendurá-lo na diária faria o corte de seis horas do consumidor descartar quase tudo.
	 */
	cron.it('o pg_cron tem os seis jobs, no horário da spec', async () => {
		const jobs = await db.execute<{ jobname: string; schedule: string }>(
			sql`select jobname, schedule from cron.job where jobname like 'dw-%' order by jobname`,
		)
		expect(jobs.rows).toEqual([
			// a distribuição automática dos leads (0087): a cada minuto, e só chama a API com a distribuição ligada
			{ jobname: 'dw-distribuicao-de-leads', schedule: '* * * * *' },
			// a leitura da conta de anúncios da Meta (0090): de hora em hora
			{ jobname: 'dw-leitura-da-meta', schedule: '5 * * * *' },
			{ jobname: 'dw-lembretes-de-visita', schedule: '*/10 * * * *' },
			{ jobname: 'dw-reconsulta-de-credito', schedule: '*/30 * * * *' },
			{ jobname: 'dw-reenvio-de-emails', schedule: '*/15 * * * *' },
			{ jobname: 'dw-rotina-diaria', schedule: '0 11 * * *' },
		])
	})

	/** A distribuição automática (0087) nasce desligada, e o job dela não chama a API enquanto estiver. */
	cron.it('o job da distribuição só chama a API com a distribuição ligada', async () => {
		const jobs = await db.execute<{ command: string }>(
			sql`select command from cron.job where jobname = 'dw-distribuicao-de-leads'`,
		)
		expect(jobs.rows[0]?.command).toContain(
			'EXISTS (SELECT 1 FROM public.distribuicao_de_leads e WHERE e.ligada)',
		)
	})

	it('a distribuição nasce desligada, com os números da proposta de 08/12 e os de 21/12', async () => {
		await truncar(['distribuicao_de_leads'])
		await db.insert(distribuicaoDeLeads).values({})
		const [linha] = await db.select().from(distribuicaoDeLeads)
		expect(linha).toMatchObject({
			ligada: false,
			ligadaEm: null,
			prazoDoAceiteMinutos: 5,
			tentativas: 3,
			abreAs: 8,
			fechaAs: 20,
			cobrancaMinutos: 60,
			avisoAGerenteMinutos: 180,
			perdidosParaPausar: 2,
			semNinguemMinutos: 10,
		})
		await truncar(['distribuicao_de_leads'])
	})

	it('a distribuição recusa números fora da faixa da saída automática e do "ninguém disponível"', async () => {
		await truncar(['distribuicao_de_leads'])
		for (const numeros of [
			{ perdidosParaPausar: 0 },
			{ perdidosParaPausar: 21 },
			{ semNinguemMinutos: 0 },
			{ semNinguemMinutos: 241 },
		]) {
			const erro = await db
				.insert(distribuicaoDeLeads)
				.values(numeros)
				.then(() => null)
				.catch((e: unknown) => e)
			expect(erro).not.toBeNull()
		}
		await truncar(['distribuicao_de_leads'])
	})
})

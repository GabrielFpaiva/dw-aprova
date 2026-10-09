import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { db } from '@shared/db/drizzle'
import { empreendimento, interesse, negociacao, solicitacao, unidade } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	EMPREENDIMENTO_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'

const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

/**
 * O backfill do valor do prédio, lido da própria migration: o banco dos testes já passou por ela, então o
 * teste roda de novo só esse comando sobre dados que ele semeia. Pelo sufixo, porque o número da migration
 * muda no rebase (a fila de migrations da leva de 08/10).
 */
function backfillDoValorDoPredio(): string {
	const pasta = join(import.meta.dir, '../migrations')
	const arquivo = readdirSync(pasta).find(nome => nome.endsWith('_sem_unidade.sql'))
	if (!arquivo) throw new Error('migration da task 93 não encontrada')
	const comando = readFileSync(join(pasta, arquivo), 'utf8')
		.split('--> statement-breakpoint')
		.find(trecho => trecho.includes('UPDATE "empreendimento"'))
	if (!comando) throw new Error('a migration da task 93 não tem o backfill do valor do prédio')
	return comando.replace(/^\s*--.*$/gm, '').trim()
}
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

const umInteresse = (unidadeId: string, estado: 'RECEBIDO' | 'NAO_SELECIONADO' = 'RECEBIDO') => ({
	id: randomUUID(),
	clienteId: CLIENTE_ID,
	unidadeId,
	corretorId: CORRETOR_ID,
	estado,
})

describe('constraints do fluxo comercial', () => {
	let testBed: TestBed

	beforeEach(async () => {
		testBed = await TestBed.create('integration', { registries: [], tables: TABELAS })
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('recusa dois interesses vivos do mesmo cliente na mesma unidade', async () => {
		await db.insert(interesse).values(umInteresse(UNIDADE_A))

		const { error } = await tryCatchAsync(() => db.insert(interesse).values(umInteresse(UNIDADE_A)))

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO)).toBe(true)
	})

	it('aceita novo interesse na unidade que o cliente já tinha perdido', async () => {
		await db.insert(interesse).values(umInteresse(UNIDADE_A, 'NAO_SELECIONADO'))

		const { error } = await tryCatchAsync(() => db.insert(interesse).values(umInteresse(UNIDADE_A)))

		expect(error).toBeNull()
	})

	it('recusa duas negociações ativas na mesma unidade', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const base = await db.insert(interesse).values(umInteresse(UNIDADE_A)).returning({ id: interesse.id })
		const interesseId = base[0]?.id as string

		await db.insert(negociacao).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId,
		})

		const { error } = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				id: randomUUID(),
				clienteId: outroCliente,
				unidadeId: UNIDADE_A,
				corretorId: CORRETOR_ID,
				interesseId,
			}),
		)

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.NEGOCIACAO_UNIDADE_ATIVA_UNICA)).toBe(true)
	})

	it('recusa duas negociações ativas do mesmo cliente', async () => {
		const primeiro = await db.insert(interesse).values(umInteresse(UNIDADE_A)).returning({ id: interesse.id })
		const segundo = await db.insert(interesse).values(umInteresse(UNIDADE_B)).returning({ id: interesse.id })

		await db.insert(negociacao).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: primeiro[0]?.id as string,
		})

		const { error } = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				id: randomUUID(),
				clienteId: CLIENTE_ID,
				unidadeId: UNIDADE_B,
				corretorId: CORRETOR_ID,
				interesseId: segundo[0]?.id as string,
			}),
		)

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.NEGOCIACAO_CLIENTE_ATIVA_UNICA)).toBe(true)
	})

	it('aceita negociação nova na unidade cuja anterior foi cancelada', async () => {
		const base = await db.insert(interesse).values(umInteresse(UNIDADE_A)).returning({ id: interesse.id })
		const interesseId = base[0]?.id as string
		const outroCliente = await semearCliente(randomUUID(), '15350946056')

		await db.insert(negociacao).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId,
			etapa: 'CANCELADA',
			encerradaEm: new Date(),
			acessoCorretorAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
		})

		const { error } = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				id: randomUUID(),
				clienteId: outroCliente,
				unidadeId: UNIDADE_A,
				corretorId: CORRETOR_ID,
				interesseId,
			}),
		)

		expect(error).toBeNull()
	})

	/**
	 * `negociacao_acesso_do_corretor_no_encerramento`: encerrada sem a data do fim do acesso seria
	 * acesso eterno ou nenhum, conforme quem lê; aberta com ela seria um prazo correndo antes do fim.
	 */
	it('recusa negociação encerrada sem a data do fim do acesso, e aberta com ela', async () => {
		const base = await db.insert(interesse).values(umInteresse(UNIDADE_A)).returning({ id: interesse.id })
		const interesseId = base[0]?.id as string
		const linha = { clienteId: CLIENTE_ID, unidadeId: UNIDADE_A, corretorId: CORRETOR_ID, interesseId }

		const encerradaSemData = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				...linha,
				id: randomUUID(),
				etapa: 'CANCELADA',
				encerradaEm: new Date(),
				acessoCorretorAte: null,
			}),
		)
		expect(encerradaSemData.error).toBeTruthy()

		const abertaComData = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				...linha,
				id: randomUUID(),
				acessoCorretorAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
			}),
		)
		expect(abertaComData.error).toBeTruthy()
	})

	it('recusa duas solicitações pendentes na mesma negociação, e duas pela mesma unidade nova', async () => {
		const base = await db.insert(interesse).values(umInteresse(UNIDADE_A)).returning({ id: interesse.id })
		const negociacaoId = randomUUID()
		await db.insert(negociacao).values({
			id: negociacaoId,
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: base[0]?.id as string,
		})

		const pedido = (unidadeNovaId: string, negId = negociacaoId) => ({
			id: randomUUID(),
			negociacaoId: negId,
			tipo: 'TROCA_DE_UNIDADE' as const,
			solicitanteId: CORRETOR_ID,
			motivo: 'cliente preferiu o andar mais alto',
			unidadeNovaId,
		})

		await db.insert(solicitacao).values(pedido(UNIDADE_B))

		const mesmaNegociacao = await tryCatchAsync(() => db.insert(solicitacao).values(pedido(UNIDADE_B)))
		expect(
			ehViolacaoDeUnicidade(mesmaNegociacao.error, CONSTRAINT.SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA),
		).toBe(true)

		/**
		 * Outra negociação, mesma unidade nova: é a corrida de dois corretores pedindo o
		 * mesmo apartamento. Quem chega depois tem que bater no índice da unidade, não no
		 * da negociação — daí as duas asserções no mesmo teste.
		 */
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const outraUnidade = await semearUnidade(randomUUID(), { numero: '103' })
		const outroInteresse = await db
			.insert(interesse)
			.values({ ...umInteresse(outraUnidade), clienteId: outroCliente })
			.returning({ id: interesse.id })
		const outraNegociacao = randomUUID()
		await db.insert(negociacao).values({
			id: outraNegociacao,
			clienteId: outroCliente,
			unidadeId: outraUnidade,
			corretorId: CORRETOR_ID,
			interesseId: outroInteresse[0]?.id as string,
		})

		const mesmaUnidade = await tryCatchAsync(() =>
			db.insert(solicitacao).values(pedido(UNIDADE_B, outraNegociacao)),
		)
		expect(
			ehViolacaoDeUnicidade(mesmaUnidade.error, CONSTRAINT.SOLICITACAO_UNIDADE_NOVA_PENDENTE_UNICA),
		).toBe(true)
	})

	/** Task 93 (reunião de 08/10): o interesse sem unidade aponta o empreendimento e a preferência de andar. */
	describe('sem unidade (0064)', () => {
		const semUnidade = (estado: 'RECEBIDO' | 'NAO_SELECIONADO' = 'RECEBIDO') => ({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			empreendimentoId: EMPREENDIMENTO_ID,
			preferenciaAndar: 'TERREO' as const,
			corretorId: CORRETOR_ID,
			estado,
		})

		it('recusa dois interesses vivos do mesmo cliente no mesmo empreendimento', async () => {
			await db.insert(interesse).values(semUnidade())

			const { error } = await tryCatchAsync(() => db.insert(interesse).values(semUnidade()))

			expect(ehViolacaoDeUnicidade(error, CONSTRAINT.INTERESSE_CLIENTE_EMPREENDIMENTO_ATIVO_UNICO)).toBe(true)
		})

		it('o de antes, com duas unidades vivas no mesmo prédio, continua aceito', async () => {
			await db.insert(interesse).values(umInteresse(UNIDADE_A))
			await db.insert(interesse).values(umInteresse(UNIDADE_B))
			await db.insert(interesse).values(semUnidade())

			expect(await db.select().from(interesse)).toHaveLength(3)
		})

		it('com unidade, o empreendimento é sempre o dela: o gatilho o deriva', async () => {
			const linha = umInteresse(UNIDADE_A)
			await db.insert(interesse).values(linha)

			const [gravado] = await db.select().from(interesse).where(eq(interesse.id, linha.id))
			expect(gravado?.empreendimentoId).toBe(EMPREENDIMENTO_ID)
		})

		/**
		 * Sem o valor do prédio, a venda sem unidade não assina (`EMPREENDIMENTO_SEM_VALOR`), e em produção
		 * nenhum empreendimento o tinha. Ele começa no "a partir de": o menor preço das unidades à venda.
		 */
		it('o valor do prédio começa no menor preço das unidades à venda', async () => {
			await db.update(unidade).set({ valor: '150000.00', estado: 'VENDIDA' }).where(eq(unidade.id, UNIDADE_B))
			await db.update(empreendimento).set({ valor: null }).where(eq(empreendimento.id, EMPREENDIMENTO_ID))

			await db.execute(sql.raw(backfillDoValorDoPredio()))

			const [predio] = await db.select().from(empreendimento).where(eq(empreendimento.id, EMPREENDIMENTO_ID))
			expect(predio?.valor).toBe('180000.00')
		})

		it('sem unidade à venda, o menor de todas; o valor já informado fica', async () => {
			await db.update(unidade).set({ estado: 'VENDIDA' })
			await db.update(unidade).set({ valor: '150000.00' }).where(eq(unidade.id, UNIDADE_B))
			await db.update(empreendimento).set({ valor: null }).where(eq(empreendimento.id, EMPREENDIMENTO_ID))
			await db.execute(sql.raw(backfillDoValorDoPredio()))
			const [semAVenda] = await db
				.select()
				.from(empreendimento)
				.where(eq(empreendimento.id, EMPREENDIMENTO_ID))
			expect(semAVenda?.valor).toBe('150000.00')

			await db
				.update(empreendimento)
				.set({ valor: '210000.00' })
				.where(eq(empreendimento.id, EMPREENDIMENTO_ID))
			await db.execute(sql.raw(backfillDoValorDoPredio()))
			const [informado] = await db
				.select()
				.from(empreendimento)
				.where(eq(empreendimento.id, EMPREENDIMENTO_ID))
			expect(informado?.valor).toBe('210000.00')
		})

		it('sem unidade e sem empreendimento, o banco recusa', async () => {
			const { error } = await tryCatchAsync(() =>
				db.insert(interesse).values({ ...semUnidade(), empreendimentoId: undefined }),
			)

			expect((error as { cause?: { code?: string } })?.cause?.code).toBe('23502')
		})
	})
})

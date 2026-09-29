import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { AbrirLead } from '@lead/usecases'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	interesse as interesseTable,
	lead as leadTable,
	negociacao as negociacaoTable,
} from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	criarCliente,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { IniciarNegociacao } from './IniciarNegociacao'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('IniciarNegociacao · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarNegociacao
	let interesses: InteresseRepository
	let abrirLead: AbrirLead

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				JORNADA_REGISTRY,
				LEAD_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(IniciarNegociacao)
		interesses = testBed.resolve(InteresseRepository)
		abrirLead = testBed.resolve(AbrirLead)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE, { numero: '101' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Dois clientes diferentes querendo a mesma unidade, prontos para fechar. */
	const pronto = async (clienteId: string) => {
		const interesse = Interesse.criar({ clienteId, unidadeId: UNIDADE, corretorId: CORRETOR_ID })
		interesse.avancar()
		interesse.avancar()
		interesse.avancar()
		if (interesse.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
			throw new Error('cenário inválido: o interesse não chegou em UNIDADE_ESCOLHIDA')
		}
		await interesses.save(interesse)
		return interesse.id.value
	}

	it('duas requisições simultâneas na mesma unidade: uma vence, a outra recebe erro de negócio', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const primeiro = await pronto(CLIENTE_ID)
		const segundo = await pronto(outroCliente)

		const resultados = await Promise.allSettled([
			usecase.execute({ interesseId: primeiro }, corretor),
			usecase.execute({ interesseId: segundo }, corretor),
		])

		const ganhou = resultados.filter(r => r.status === 'fulfilled')
		const perdeu = resultados.filter(r => r.status === 'rejected')

		expect(ganhou).toHaveLength(1)
		expect(perdeu).toHaveLength(1)

		/**
		 * O que importa é ser erro de negócio, e não 500: tanto o índice único quanto o
		 * compare-and-set do estoque são desfechos legítimos desta corrida, e qual dos dois
		 * chega primeiro depende do escalonamento do Postgres.
		 */
		const codigo = ((perdeu[0] as PromiseRejectedResult).reason as BaseError).code
		expect(['UNIDADE_JA_EM_NEGOCIACAO', 'UNIDADE_INDISPONIVEL']).toContain(codigo)
	})

	/**
	 * Review da #133: o interesse não é travado na entrada (a corrida entre duas negociações travava
	 * em deadlock), então a etapa é conferida de novo com a linha travada. Encerrado na outra aba no
	 * meio, a negociação não nasce.
	 */
	it('o interesse encerrado na outra aba no meio do início: recusa e desfaz tudo', async () => {
		const interesseId = await pronto(CLIENTE_ID)
		const esperar = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

		let inicio: ReturnType<typeof tryCatchAsync<unknown>> | undefined
		await db.transaction(async tx => {
			await tx.select().from(interesseTable).where(eq(interesseTable.id, interesseId)).for('update')
			inicio = tryCatchAsync(() => usecase.execute({ interesseId }, corretor))
			await esperar(300)
			await tx
				.update(interesseTable)
				.set({ estado: EstadoInteresse.NAO_SELECIONADO, encerradoEm: new Date() })
				.where(eq(interesseTable.id, interesseId))
		})
		const { error } = await (inicio as NonNullable<typeof inicio>)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ESTA_PRONTO')
		expect(await db.select().from(negociacaoTable)).toHaveLength(0)
		expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.NAO_SELECIONADO)
	})

	/**
	 * Review do Codex na #151: o lead vivo trava a negociação (`exigirCreditoLiberado`), mas abrir o lead
	 * e iniciar a negociação do mesmo cliente do Hub (sem jornada) eram leituras simples dos dois lados.
	 * Cada um via "sem lead" / "sem negociação", e o cliente acabava negociando com lead vivo. Os dois
	 * caminhos travam a linha do cliente e conferem o outro depois da trava.
	 *
	 * Deterministas: um lado roda numa transação aberta de fora, que só confirma depois de o outro
	 * começar; sem a trava, o outro não espera e passa.
	 */
	describe('lead × negociação do mesmo cliente do Hub', () => {
		const esperar = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
		const doHub = async () =>
			(await criarCliente({ corretorId: CORRETOR_ID, origem: 'HUB', cpf: '11144477735' })).id

		it('o lead aberto primeiro segura a negociação que começa no meio', async () => {
			const clienteId = await doHub()
			const interesseId = await pronto(clienteId)

			let inicio: ReturnType<typeof tryCatchAsync<unknown>> | undefined
			await db.transaction(async tx => {
				await abrirLead.execute({ clienteId }, { ...corretor, tx })
				inicio = tryCatchAsync(() => usecase.execute({ interesseId }, corretor))
				await esperar(300)
			})
			const { error } = await (inicio as NonNullable<typeof inicio>)

			expect((error as BaseError).code).toBe('CREDITO_NAO_LIBERADO')
			expect(await db.select().from(negociacaoTable)).toHaveLength(0)
		})

		it('a negociação iniciada primeiro recusa o lead que se abre no meio', async () => {
			const clienteId = await doHub()
			const interesseId = await pronto(clienteId)

			let abertura: ReturnType<typeof tryCatchAsync<unknown>> | undefined
			await db.transaction(async tx => {
				await usecase.execute({ interesseId }, { ...corretor, tx })
				abertura = tryCatchAsync(() => abrirLead.execute({ clienteId }, corretor))
				await esperar(300)
			})
			const { error } = await (abertura as NonNullable<typeof abertura>)

			expect((error as BaseError).code).toBe('CLIENTE_EM_NEGOCIACAO')
			expect(await db.select().from(leadTable)).toHaveLength(0)
		})
	})
})

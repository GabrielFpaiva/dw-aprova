import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor } from '@equipe/repositories'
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
import { pool } from '@shared/db/drizzle/client'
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
	criarInteresse,
	OUTRO_CORRETOR,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { eq, sql } from 'drizzle-orm'
import { AbrirNegociacaoDireta } from './AbrirNegociacaoDireta'
import { IniciarNegociacao } from './IniciarNegociacao'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

/** O código do erro, ou nulo quando a promessa resolve (o molde do `AceitarLead.corrida.test`). */
const codigoDe = async (promessa: Promise<unknown>) => {
	try {
		await promessa
	} catch (erro) {
		return (erro as BaseError).code ?? (erro as { cause?: { code?: string } }).cause?.code ?? String(erro)
	}
	return null
}

/** Espera o banco relatar uma sessão bloqueada por outra. */
const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

/**
 * A saída de carteira do corretor no meio de `acao`, no molde do `transferirCarteira`: os dois usuários travados
 * (`FOR NO KEY UPDATE`, na ordem do id), e depois a própria `CarteiraDoCorretor.transferir`, que leva clientes,
 * negociações, interesses, visitas e leads. Imitar só o `update cliente` deixava o interesse com o corretor antigo, e
 * o teste aprovava a negociação aberta em nome dele para um cliente que já era de outro (3ª revisão da task 118).
 * Devolve o código dos dois lados.
 */
const comSaidaDeCarteira = async (carteira: CarteiraDoCorretor, acao: () => Promise<unknown>) => {
	let resultado: Promise<string | null> = Promise.resolve('não começou')
	const fora = codigoDe(
		db.transaction(async tx => {
			for (const id of [CORRETOR_ID, OUTRO_CORRETOR].sort()) {
				await tx.execute(sql`select id from usuario where id = ${id} for no key update`)
			}
			resultado = codigoDe(acao())
			expect(await alguemEsperandoTrava()).toBe(true)
			await carteira.transferir(CORRETOR_ID, OUTRO_CORRETOR, tx)
		}),
	)
	return [await fora, await resultado]
}

describe('IniciarNegociacao · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarNegociacao
	let interesses: InteresseRepository
	let abrirLead: AbrirLead
	let abrirDireta: AbrirNegociacaoDireta
	let carteira: CarteiraDoCorretor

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
				VISITA_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(IniciarNegociacao)
		abrirDireta = testBed.resolve(AbrirNegociacaoDireta)
		carteira = testBed.resolve(CarteiraDoCorretor)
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

		/**
		 * Aquece o pool aqui, imediatamente antes da corrida (task 104): sem isto a 2ª chamada espera ~80 ms
		 * pela conexão nova e chega depois de o vencedor encerrar o interesse, recebendo
		 * INTERESSE_NAO_ESTA_PRONTO; o teste media a latência de conexão, não a corrida. Fica dentro do teste
		 * e não no beforeAll porque o pool fecha a conexão ociosa em 10 s e o aquecimento esfriaria.
		 */
		const conexoes = await Promise.all([pool.connect(), pool.connect()])
		for (const conexao of conexoes) conexao.release()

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
	 * Revisão da task 118, achado 1: o trigger da carteira trava o usuário gravado em `corretor_id` (`FOR SHARE`) no
	 * INSERT da negociação, e o cliente já estava travado pela trava de crédito. A saída de carteira trava o usuário
	 * (`FOR NO KEY UPDATE`) e depois reescreve os clientes dele: círculo, 40P01. Agora o usuário vem antes do cliente.
	 */
	it('a saída de carteira do corretor ao mesmo tempo: sem deadlock', async () => {
		const clienteId = (await criarCliente({ corretorId: CORRETOR_ID, origem: 'HUB', cpf: '11144477735' })).id
		const interesseId = await pronto(clienteId)

		const [fora, inicio] = await comSaidaDeCarteira(carteira, () =>
			usecase.execute({ interesseId }, corretor),
		)

		/**
		 * O resultado de cada lado, e não só "sem 40P01" (a corrida que não aconteceu reprova pelo `fora`, 2ª revisão):
		 * a saída passa, e o início, que esperou, relê o interesse já do corretor novo e não abre (#189).
		 */
		expect([fora, inicio]).toEqual([null, 'INTERESSE_NAO_ENCONTRADO'])
		expect(
			await db.select().from(negociacaoTable).where(eq(negociacaoTable.clienteId, clienteId)),
		).toHaveLength(0)
	})

	/**
	 * O mesmo círculo pelo `AbrirNegociacaoDireta` (revisão da task 118, achado 1c): ele trava o cliente na trava de
	 * crédito antes de delegar ao `IniciarNegociacao`, então a trava do usuário precisa vir antes dela, nele.
	 */
	it('AbrirNegociacaoDireta × a saída de carteira do corretor: sem deadlock', async () => {
		const clienteId = (await criarCliente({ corretorId: CORRETOR_ID, origem: 'HUB', cpf: '11144477735' })).id
		await criarInteresse({
			clienteId,
			unidadeId: UNIDADE,
			corretorId: CORRETOR_ID,
			estado: 'CONTATO_REALIZADO',
		})

		const [fora, abertura] = await comSaidaDeCarteira(carteira, () =>
			abrirDireta.execute({ clienteId, unidadeId: UNIDADE }, corretor),
		)

		/**
		 * O resultado de cada lado, e não só "sem 40P01" (a corrida que não aconteceu reprova pelo `fora`): a saída
		 * passa, e a abertura, que esperou, relê o cliente já de outro corretor e responde como inexistente (#189).
		 */
		expect([fora, abertura]).toEqual([null, 'CLIENTE_NAO_ENCONTRADO'])
		expect(
			await db.select().from(negociacaoTable).where(eq(negociacaoTable.clienteId, clienteId)),
		).toHaveLength(0)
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
	 * Review do Codex na #151: abrir o lead e iniciar a negociação do mesmo cliente do Hub (sem jornada)
	 * eram leituras simples dos dois lados. Os dois caminhos travam a linha do cliente e conferem o outro
	 * depois da trava. Desde a task 60 o lead vivo não trava mais a negociação (é a porta de entrada de
	 * todo cliente); fica o outro lado: cliente que já negocia não ganha lead.
	 *
	 * Determinista: um lado roda numa transação aberta de fora, que só confirma depois de o outro
	 * começar; sem a trava, o outro não espera e passa.
	 */
	describe('lead × negociação do mesmo cliente do Hub', () => {
		const esperar = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
		const doHub = async () =>
			(await criarCliente({ corretorId: CORRETOR_ID, origem: 'HUB', cpf: '11144477735' })).id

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

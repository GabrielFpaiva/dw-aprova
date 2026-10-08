import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { db, pool } from '@shared/db/drizzle'
import { empreendimento, jornada } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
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
import { eq } from 'drizzle-orm'
import { RegistrarInteresse } from './RegistrarInteresse'

const UNIDADE_ID = '4c6e8a02-3d5f-4b71-9a20-6e8f1a2b3c40'

/**
 * O mock é um `Map` sem noção de índice único — o caminho `INTERESSE_JA_REGISTRADO` só
 * existe contra o Postgres, e `POST /interesses` é rota pública: duplo toque no botão do
 * app é exatamente o gatilho que o índice parcial `interesse_cliente_unidade_ativo_unico`
 * existe para arbitrar. Sem este teste, um nome de constraint errado em
 * `RegistrarInteresse` viraria 500 em produção sem nada na suíte acusar.
 */
describe('RegistrarInteresse · integração', () => {
	let testBed: TestBed
	let interesses: InteresseRepository
	let registrarInteresse: RegistrarInteresse

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, ESTOQUE_REGISTRY],
			tables: TABELAS,
		})
		interesses = testBed.resolve(InteresseRepository)
		registrarInteresse = testBed.resolve(RegistrarInteresse)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente(CLIENTE_ID)
		await semearUnidade(UNIDADE_ID)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/**
	 * Task 85 (reunião de 08/10): o cliente que ainda não foi triado, com a pré-aprovação em análise ou com
	 * a jornada bloqueada pelo bureau antes da task 58, registra interesse. A trava da jornada bloqueada
	 * fica na negociação (`exigirCreditoLiberado`), não no interesse.
	 */
	for (const estado of ['EM_ANALISE', 'BLOQUEADO_CORRETOR', 'CPF_INFORMADO'] as const) {
		it(`com a jornada em ${estado}, sem triagem, o cliente registra interesse`, async () => {
			await db.insert(jornada).values({
				id: '7d1e2f30-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
				clienteId: CLIENTE_ID,
				estado,
				documentosEnviados: estado === 'EM_ANALISE' ? 4 : 0,
			})

			const { id } = await registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID })

			expect((await interesses.findById(id))?.clienteId.value).toBe(CLIENTE_ID)
		})
	}

	/** O `findAVenda` do Postgres, pelo join com o empreendimento (decisões da supertask de 29/09, item 10). */
	it('empreendimento oculto do app não recebe interesse', async () => {
		await db.update(empreendimento).set({ publicado: false }).where(eq(empreendimento.id, EMPREENDIMENTO_ID))

		const { error } = await tryCatchAsync(() =>
			registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID }),
		)

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
	})

	it('a segunda tentativa do mesmo cliente na mesma unidade vira INTERESSE_JA_REGISTRADO, não 500', async () => {
		await registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID })

		const { error } = await tryCatchAsync(() =>
			registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID }),
		)

		expect((error as BaseError).code).toBe('INTERESSE_JA_REGISTRADO')
	})

	/**
	 * O outro lado do índice parcial, que é o que prova que ele está certo e não só
	 * restritivo: encerrado sai da unicidade, e o mesmo par cliente/unidade pode nascer de
	 * novo — um cliente que desistiu e voltou atrás não fica trancado para sempre.
	 */
	it('depois de encerrado o primeiro, o mesmo cliente registra de novo na mesma unidade', async () => {
		const primeiro = await registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID })
		const gravado = await interesses.findById(primeiro.id)
		if (!gravado) throw new Error('interesse não gravado')
		gravado.encerrar()
		await interesses.save(gravado)

		const segundo = await registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID })

		expect(segundo.id).not.toBe(primeiro.id)
		expect(await interesses.findById(segundo.id)).not.toBeNull()
	})

	/** A corrida de verdade: duas chamadas simultâneas, e só uma pode vencer o índice parcial. */
	it('sob corrida, só uma das duas chamadas registra o interesse', async () => {
		const resultados = await Promise.allSettled([
			registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID }),
			registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID }),
		])

		const vencedoras = resultados.filter(r => r.status === 'fulfilled')
		const perdedoras = resultados.filter(r => r.status === 'rejected') as PromiseRejectedResult[]

		expect(vencedoras).toHaveLength(1)
		expect(perdedoras).toHaveLength(1)
		expect((perdedoras[0]?.reason as BaseError | undefined)?.code).toBe('INTERESSE_JA_REGISTRADO')
	})

	/**
	 * Review da #84: o cliente sem corretor pode estar ganhando um (`IdentificarCliente`) enquanto
	 * registra um interesse. Sem a trava, o interesse lia o `null` de antes da atribuição e nascia sem
	 * dono depois de ela já ter levado os filhos do cliente. Travado, ele espera e copia o corretor.
	 */
	it('com a atribuição do corretor em andamento, o interesse espera e nasce com o corretor', async () => {
		const conexao = await pool.connect()
		try {
			await conexao.query('begin')
			await conexao.query('update cliente set corretor_id = $1 where id = $2 and corretor_id is null', [
				CORRETOR_ID,
				CLIENTE_ID,
			])

			const registro = registrarInteresse.execute({ unidadeId: UNIDADE_ID }, { clienteId: CLIENTE_ID })
			await new Promise(resolve => setTimeout(resolve, 300))
			await conexao.query('commit')
			const { id } = await registro

			expect((await interesses.findById(id))?.corretorId?.value).toBe(CORRETOR_ID)
		} finally {
			conexao.release()
		}
	})
})

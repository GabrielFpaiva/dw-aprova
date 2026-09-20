import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY } from '@interesse/registry'
import { db } from '@shared/db/drizzle'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'
import { InteresseRepository } from './InteresseRepository'

const CORRESPONDENTE_ID = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'
const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

describe('InteresseRepository', () => {
	let testBed: TestBed
	let repository: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const novo = (unidadeId = UNIDADE_A, clienteId = CLIENTE_ID, corretorId: string | null = CORRETOR_ID) =>
		Interesse.criar({ clienteId, unidadeId, corretorId })

	it('grava e lê pelo id', async () => {
		const interesse = novo()
		await repository.save(interesse)

		expect((await repository.findById(interesse.id.value))?.unidadeId.value).toBe(UNIDADE_A)
	})

	it('regrava o mesmo interesse sem duplicar, preservando a etapa', async () => {
		const interesse = novo()
		await repository.save(interesse)
		interesse.avancar()
		await repository.save(interesse)

		const lido = await repository.findById(interesse.id.value)
		expect(lido?.estado).toBe(interesse.estado)
	})

	it('lista os vivos do cliente e ignora os encerrados', async () => {
		const vivo = novo(UNIDADE_A)
		const morto = novo(UNIDADE_B)
		morto.encerrar()
		await repository.save(vivo)
		await repository.save(morto)

		const vivos = await repository.findVivosDoCliente(CLIENTE_ID)

		expect(vivos).toHaveLength(1)
		expect(vivos[0]?.unidadeId.value).toBe(UNIDADE_A)
	})

	it('lista os vivos da unidade, de clientes diferentes', async () => {
		const outro = await semearCliente(randomUUID(), '15350946056')
		await repository.save(novo(UNIDADE_A, CLIENTE_ID))
		await repository.save(novo(UNIDADE_A, outro))

		expect(await repository.findVivosDaUnidade(UNIDADE_A)).toHaveLength(2)
	})

	it('o corretor só enxerga a própria fila', async () => {
		const outro = await semearCliente(randomUUID(), '15350946056')
		await repository.save(novo(UNIDADE_A, CLIENTE_ID, CORRETOR_ID))
		await repository.save(novo(UNIDADE_B, outro, OUTRO_CORRETOR))

		const daCarteira = await repository.findMany(
			{ tipo: 'CARTEIRA', corretorId: CORRETOR_ID },
			PAGINA_INTEIRA,
		)

		expect(daCarteira).toHaveLength(1)
		expect(daCarteira[0]?.corretorId?.value).toBe(CORRETOR_ID)
	})

	it('TODOS alcança clientes de corretores diferentes', async () => {
		const outro = await semearCliente(randomUUID(), '15350946056')
		await repository.save(novo(UNIDADE_A, CLIENTE_ID, CORRETOR_ID))
		await repository.save(novo(UNIDADE_B, outro, OUTRO_CORRETOR))

		expect(await repository.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(2)
	})

	/**
	 * Um por vez, e não em lote: `created_at` é `now()`, que numa transação só devolve o
	 * mesmo instante para todas as linhas — e aí o teste mediria o desempate por `id`, não
	 * a data.
	 */
	it('devolve o mais novo primeiro, dentro da carteira', async () => {
		const outro = await semearCliente(randomUUID(), '15350946056')
		const a = novo(UNIDADE_A, CLIENTE_ID, CORRETOR_ID)
		await repository.save(a)
		const b = novo(UNIDADE_B, CLIENTE_ID, CORRETOR_ID)
		await repository.save(b)
		const c = novo(UNIDADE_A, outro, CORRETOR_ID)
		await repository.save(c)

		const pagina = await repository.findMany(
			{ tipo: 'CARTEIRA', corretorId: CORRETOR_ID },
			{ limite: 2, offset: 0 },
		)

		expect(pagina.map(interesse => interesse.id.value)).toEqual([c.id.value, b.id.value])
	})

	it('quem não alcança ninguém não consulta o banco', async () => {
		await repository.save(novo())

		expect(await repository.findMany({ tipo: 'NENHUM' }, PAGINA_INTEIRA)).toEqual([])
	})

	/**
	 * O correspondente entra depois que a venda começa: a fila de interesse não é dele. Sem
	 * este caso tratado, ele cairia no ramo de quem alcança tudo e leria a fila inteira — uma
	 * falha de permissão que não quebra compilação nenhuma.
	 */
	it('o correspondente não alcança fila de interesse', async () => {
		await repository.save(novo())

		const fila = await repository.findMany(
			{ tipo: 'ATRIBUIDOS', correspondenteId: CORRESPONDENTE_ID },
			PAGINA_INTEIRA,
		)

		expect(fila).toEqual([])
	})

	/**
	 * A trava é o que impede duas transições simultâneas de se sobrescreverem. Provar isso
	 * com duas promessas soltas não vale: elas podem se serializar por acaso e o teste
	 * passaria contra o código sem trava. Aqui a prova é o próprio Postgres — a transação B
	 * só é liberada depois que o banco confirma, em `pg_blocking_pids`, que alguém está
	 * esperando uma trava. Sem `FOR UPDATE` ninguém espera, e a espera estoura.
	 */
	describe('findById trava a linha para quem vai gravar', () => {
		/** Espera o banco relatar uma sessão bloqueada por outra. Devolve se chegou a ver. */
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

		it('a segunda transição espera a primeira commitar e relê o estado novo', async () => {
			const interesse = novo()
			await repository.save(interesse)

			let avisarQueEscreveu = () => {}
			const escreveu = new Promise<void>(resolve => {
				avisarQueEscreveu = resolve
			})
			let liberarCommit = () => {}
			const podeCommitar = new Promise<void>(resolve => {
				liberarCommit = resolve
			})

			const transacaoA = db.transaction(async tx => {
				const carregado = await repository.findById(interesse.id.value, tx)
				carregado?.avancar()
				if (carregado) await repository.save(carregado, tx)
				avisarQueEscreveu()
				await podeCommitar
			})

			await escreveu

			let estadoVistoPorB: EstadoInteresse | undefined
			const transacaoB = db.transaction(async tx => {
				estadoVistoPorB = (await repository.findById(interesse.id.value, tx))?.estado
			})

			const esperou = await alguemEsperandoTrava()
			liberarCommit()
			await transacaoA
			await transacaoB

			expect(esperou).toBe(true)
			expect(estadoVistoPorB).toBe(EstadoInteresse.CONTATO_REALIZADO)
		})
	})
})

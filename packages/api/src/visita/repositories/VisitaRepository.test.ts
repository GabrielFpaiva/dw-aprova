import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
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
import { Visita } from '@visita/entities'
import { EstadoVisita } from '@visita/enums'
import { INSTANCE_REGISTRY } from '@visita/registry'
import { sql } from 'drizzle-orm'
import { VisitaRepository } from './VisitaRepository'

/**
 * `interesse_cliente_unidade_ativo_unico` é único parcial em `(cliente_id, unidade_id)`
 * sobre os estados vivos do interesse. `comInteresse()` cria um interesse vivo a cada
 * chamada, então os dois testes que chamam duas vezes precisam de unidades diferentes —
 * senão o segundo `save()` do interesse estoura o índice antes de o teste chegar onde
 * queria. Mesmo padrão de `InteresseRepository.test.ts` na `main`.
 */
const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
const DAQUI_A_TRES_DIAS = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
const DAQUI_A_CINCO_DIAS = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)

describe('VisitaRepository', () => {
	let testBed: TestBed
	let repository: VisitaRepository
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(VisitaRepository)
		interesses = testBed.resolve(InteresseRepository)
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

	/** A visita pende do interesse, então todo cenário começa com um interesse real. */
	const comInteresse = async (unidadeId = UNIDADE_A, corretorId: string | null = CORRETOR_ID) => {
		const interesse = Interesse.criar({ clienteId: CLIENTE_ID, unidadeId, corretorId })
		interesse.avancar()
		await interesses.save(interesse)
		return interesse.id.value
	}

	const nova = (
		interesseId: string,
		unidadeId = UNIDADE_A,
		inicioEm = DAQUI_A_TRES_DIAS,
		corretorId: string | null = CORRETOR_ID,
	) =>
		Visita.criar({
			interesseId,
			clienteId: CLIENTE_ID,
			unidadeId,
			corretorId,
			inicioEm,
			local: 'Estande de vendas',
		})

	it('grava e lê pelo id, preservando as duas pontas', async () => {
		const visita = nova(await comInteresse())
		await repository.save(visita)

		const lida = await repository.findById(visita.id.value)
		expect(lida?.inicioEm.toISOString()).toBe(visita.inicioEm.toISOString())
		expect(lida?.fimEm.toISOString()).toBe(visita.fimEm.toISOString())
		expect(lida?.local).toBe('Estande de vendas')
	})

	it('regrava a mesma visita sem duplicar, preservando o cancelamento', async () => {
		const visita = nova(await comInteresse())
		await repository.save(visita)
		visita.cancelar('cliente desmarcou')
		await repository.save(visita)

		const lida = await repository.findById(visita.id.value)
		expect(lida?.estado).toBe(visita.estado)
		expect(lida?.motivoEncerramento).toBe('cliente desmarcou')
	})

	it('a viva do interesse ignora a cancelada', async () => {
		const interesseId = await comInteresse()
		const morta = nova(interesseId)
		morta.cancelar('cliente desmarcou')
		await repository.save(morta)

		expect(await repository.findVivaDoInteresse(interesseId)).toBeNull()

		const viva = nova(interesseId, UNIDADE_A, DAQUI_A_CINCO_DIAS)
		await repository.save(viva)

		expect((await repository.findVivaDoInteresse(interesseId))?.id.value).toBe(viva.id.value)
	})

	it('a carteira do corretor não enxerga a visita do outro', async () => {
		await repository.save(nova(await comInteresse(UNIDADE_A), UNIDADE_A, DAQUI_A_TRES_DIAS, CORRETOR_ID))
		await repository.save(
			nova(await comInteresse(UNIDADE_B, OUTRO_CORRETOR), UNIDADE_B, DAQUI_A_CINCO_DIAS, OUTRO_CORRETOR),
		)

		const minhas = await repository.findMany(
			{ tipo: 'CARTEIRA', corretorId: CORRETOR_ID },
			{},
			PAGINA_INTEIRA,
		)
		const todas = await repository.findMany({ tipo: 'TODOS' }, {}, PAGINA_INTEIRA)

		expect(minhas).toHaveLength(1)
		expect(todas).toHaveLength(2)
	})

	it('o correspondente e quem não opera carteira não alcançam visita nenhuma', async () => {
		await repository.save(nova(await comInteresse()))

		expect(
			await repository.findMany({ tipo: 'ATRIBUIDOS', correspondenteId: CORRETOR_ID }, {}, PAGINA_INTEIRA),
		).toHaveLength(0)
		expect(await repository.findMany({ tipo: 'NENHUM' }, {}, PAGINA_INTEIRA)).toHaveLength(0)
	})

	it('filtra por janela de data e ordena pela agenda', async () => {
		const primeira = nova(await comInteresse(UNIDADE_A), UNIDADE_A, DAQUI_A_TRES_DIAS)
		const segunda = nova(await comInteresse(UNIDADE_B), UNIDADE_B, DAQUI_A_CINCO_DIAS)
		await repository.save(segunda)
		await repository.save(primeira)

		const todas = await repository.findMany({ tipo: 'TODOS' }, {}, PAGINA_INTEIRA)
		expect(todas.map(v => v.id.value)).toEqual([primeira.id.value, segunda.id.value])

		const janela = await repository.findMany(
			{ tipo: 'TODOS' },
			{ de: DAQUI_A_TRES_DIAS, ate: new Date(DAQUI_A_TRES_DIAS.getTime() + 60 * 60 * 1000) },
			PAGINA_INTEIRA,
		)
		expect(janela.map(v => v.id.value)).toEqual([primeira.id.value])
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
			const visita = nova(await comInteresse())
			await repository.save(visita)

			let avisarQueEscreveu = () => {}
			const escreveu = new Promise<void>(resolve => {
				avisarQueEscreveu = resolve
			})
			let liberarCommit = () => {}
			const podeCommitar = new Promise<void>(resolve => {
				liberarCommit = resolve
			})

			const transacaoA = db.transaction(async tx => {
				const carregada = await repository.findById(visita.id.value, tx)
				carregada?.cancelar('cliente desmarcou')
				if (carregada) await repository.save(carregada, tx)
				avisarQueEscreveu()
				await podeCommitar
			})

			await escreveu

			let estadoVistoPorB: EstadoVisita | undefined
			const transacaoB = db.transaction(async tx => {
				estadoVistoPorB = (await repository.findById(visita.id.value, tx))?.estado
			})

			const esperou = await alguemEsperandoTrava()
			liberarCommit()
			await transacaoA
			await transacaoB

			expect(esperou).toBe(true)
			expect(estadoVistoPorB).toBe(EstadoVisita.CANCELADA)
		})
	})

	it('o histórico guarda o par de datas de cada remarcação', async () => {
		const visita = nova(await comInteresse())
		await repository.save(visita)

		const anterior = visita.reagendar(DAQUI_A_CINCO_DIAS)
		await repository.save(visita)
		await repository.registrarRemarcacao({
			visitaId: visita.id.value,
			inicioAnterior: anterior.inicioEm,
			fimAnterior: anterior.fimEm,
			inicioNovo: visita.inicioEm,
			fimNovo: visita.fimEm,
			motivo: 'cliente pediu outro dia',
			remarcadoPor: CORRETOR_ID,
		})

		const historico = await repository.historicoDaVisita(visita.id.value)
		expect(historico).toHaveLength(1)
		expect(historico[0]?.inicioAnterior.toISOString()).toBe(DAQUI_A_TRES_DIAS.toISOString())
		expect(historico[0]?.inicioNovo.toISOString()).toBe(DAQUI_A_CINCO_DIAS.toISOString())
	})
})

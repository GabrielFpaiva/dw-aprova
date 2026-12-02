import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { POR_PAGINA, POR_PAGINA_DE_LEADS_E_CLIENTES } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente, lead } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { inArray } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { CarteiraDeClientes } from './CarteiraDeClientes'
import { CarteiraDoCorretor } from './CarteiraDoCorretor'
import { LeadsDoCorretor } from './LeadsDoCorretor'
import { LeadsDoGerente } from './LeadsDoGerente'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
/** A gerente no modo corretor (task 118): age como corretor, com o id dela, e vê só a carteira dela. */
const gerenteComoCorretor = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const AGORA = new Date('2026-11-12T15:00:00-03:00')
/** Todas as linhas no mesmo instante: só o desempate por `id` segura a ordem entre as páginas. */
const MESMO_INSTANTE = new Date('2026-11-10T12:00:00-03:00')
const DO_CORRETOR = 15
const DO_OUTRO = 10
const DA_GERENTE = 3
const TODOS = DO_CORRETOR + DO_OUTRO + DA_GERENTE

type Lida = { pagina?: { atual: number; porPagina: number; total: number } | null }

/**
 * Task 121: Leads e Clientes do Hub em páginas de 10, com o total do recorte de quem lê. 28 linhas: 15 do
 * corretor, 10 do outro e 3 da gerente que vende.
 */
describe('hub · leads e clientes paginados, 10 por página (task 121)', () => {
	let bed: TestBed
	let sequencia = 0

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		sequencia = 0
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/** `n` clientes da carteira de `corretorId`, cada um com o seu lead, todos no mesmo instante. */
	async function semear(n: number, corretorId: string, nome = (i: number) => `Cliente ${i}`) {
		const clientes = Array.from({ length: n }, (_, i) => ({
			id: randomUUID(),
			cpf: String(20000000000 + sequencia++),
			nome: nome(i),
			corretorId,
			createdAt: MESMO_INSTANTE,
			updatedAt: MESMO_INSTANTE,
		}))
		await db.insert(cliente).values(clientes)
		const leads = clientes.map(c => ({
			id: randomUUID(),
			clienteId: c.id,
			estado: 'NOVO' as const,
			createdAt: MESMO_INSTANTE,
			updatedAt: MESMO_INSTANTE,
		}))
		await db.insert(lead).values(leads)
		return { clientes: clientes.map(c => c.id), leads: leads.map(l => l.id) }
	}

	const semearAsTresCarteiras = async () => ({
		doCorretor: await semear(DO_CORRETOR, CORRETOR_ID),
		doOutro: await semear(DO_OUTRO, OUTRO_CORRETOR),
		daGerente: await semear(DA_GERENTE, ADMIN_ID),
	})

	/** Lê da página 1 até a primeira depois do fim, e confere tamanho, total, repetição e ordem. */
	async function confereAsPaginas(
		ler: (pagina: number) => Promise<Lida>,
		ids: (lida: never) => string[],
		esperados: string[],
		desempate: 'id crescente' | 'id decrescente' = 'id crescente',
	) {
		const total = esperados.length
		const cheias = Math.floor(total / 10)
		const tamanhos = [...Array(cheias).fill(10), ...(total % 10 ? [total % 10] : []), 0]
		const lidas = await Promise.all(tamanhos.map((_, i) => ler(i + 1)))
		const porPagina = lidas.map(ids as (lida: Lida) => string[])
		// a última página parcial, e a de depois do fim vazia com o total certo
		expect(porPagina.map(p => p.length)).toEqual(tamanhos)
		expect(lidas.map(l => l.pagina)).toEqual(tamanhos.map((_, i) => ({ atual: i + 1, porPagina: 10, total })))
		// nenhuma linha repete nem some, e nenhuma é de fora do escopo
		const ordenados = [...esperados].sort()
		expect(porPagina.flat()).toEqual(desempate === 'id crescente' ? ordenados : ordenados.reverse())
	}

	it('o tamanho é 10 nestas listas, e as outras do Hub seguem em 50', () => {
		expect(POR_PAGINA_DE_LEADS_E_CLIENTES).toBe(10)
		expect(POR_PAGINA).toBe(50)
	})

	describe('clientes', () => {
		const a03 = (input: object, ctx = gerente) =>
			bed.resolve<CarteiraDeClientes>(CarteiraDeClientes).execute(input, ctx)
		const b04 = (input: object, ctx = corretor) =>
			bed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor).execute(input, ctx)
		const ids = (l: { clientes: { id: string }[] }) => l.clientes.map(c => c.id)

		it('o gerente pagina os clientes de todos os corretores', async () => {
			const { doCorretor, doOutro, daGerente } = await semearAsTresCarteiras()
			await confereAsPaginas(pagina => a03({ pagina }), ids, [
				...doCorretor.clientes,
				...doOutro.clientes,
				...daGerente.clientes,
			])
			// sem `pagina`, a primeira
			expect((await a03({})).pagina).toEqual({ atual: 1, porPagina: 10, total: TODOS })
		})

		it('o gerente com o seletor de corretor: o total é o daquele corretor', async () => {
			const { doOutro } = await semearAsTresCarteiras()
			await confereAsPaginas(pagina => a03({ pagina, corretorId: OUTRO_CORRETOR }), ids, doOutro.clientes)
		})

		it('o corretor pagina só a carteira dele, e o total é o dela', async () => {
			const { doCorretor, doOutro } = await semearAsTresCarteiras()
			await confereAsPaginas(pagina => b04({ pagina }), ids, doCorretor.clientes)
			await confereAsPaginas(pagina => b04({ pagina }, outroCorretor), ids, doOutro.clientes)
		})

		it('a gerente no modo corretor pagina só a carteira dela', async () => {
			const { daGerente } = await semearAsTresCarteiras()
			await confereAsPaginas(pagina => b04({ pagina }, gerenteComoCorretor), ids, daGerente.clientes)
		})

		it('o correspondente pagina só os clientes dos processos dele', async () => {
			const { doCorretor } = await semearAsTresCarteiras()
			const emp = await criarEmpreendimento()
			const dele = doCorretor.clientes.slice(0, 12)
			for (const [i, clienteId] of dele.entries())
				await criarNegociacao({
					clienteId,
					unidadeId: (await criarUnidade(emp.id, { numero: String(100 + i) })).id,
					corretorId: CORRETOR_ID,
					correspondenteId: CORRESPONDENTE_ID,
					updatedAt: MESMO_INSTANTE,
				})
			const lidas = await Promise.all([1, 2, 3].map(pagina => a03({ pagina }, correspondente)))
			expect(lidas.map(l => l.pagina)).toEqual([1, 2, 3].map(atual => ({ atual, porPagina: 10, total: 12 })))
			expect(lidas.flatMap(ids).sort()).toEqual([...dele].sort())
		})

		it('com a busca, o total é o da busca', async () => {
			await semear(12, CORRETOR_ID, i => `Ana ${i}`)
			await semear(5, CORRETOR_ID, i => `Bruno ${i}`)
			for (const lida of [await a03({ busca: 'Ana', pagina: 2 }), await b04({ busca: 'Ana', pagina: 2 })]) {
				expect(lida.pagina).toEqual({ atual: 2, porPagina: 10, total: 12 })
				expect(lida.clientes).toHaveLength(2)
				expect(lida.contagem.TODOS).toBe(17)
			}
		})

		it('lista vazia: nenhuma linha e total 0', async () => {
			for (const lida of [await a03({}), await b04({})]) {
				expect(lida.clientes).toEqual([])
				expect(lida.pagina).toEqual({ atual: 1, porPagina: 10, total: 0 })
			}
		})

		it('o tamanho não se escolhe, e a página inválida é recusada', async () => {
			await semear(12, CORRETOR_ID)
			for (const porPagina of ['1000', '0', '-5', 'abc'])
				for (const lida of [await a03({ porPagina }), await b04({ porPagina })]) {
					expect(lida.clientes).toHaveLength(10)
					expect(lida.pagina.porPagina).toBe(10)
				}
			for (const pagina of ['0', '-1', '1.5', 'abc']) {
				expect(await erroDe(a03({ pagina }))).toBeInstanceOf(ZodError)
				expect(await erroDe(b04({ pagina }))).toBeInstanceOf(ZodError)
			}
			// da URL ela vem como texto
			expect((await a03({ pagina: '2' })).clientes).toHaveLength(2)
		})
	})

	describe('leads', () => {
		const a02 = (input: object, ctx = gerente) =>
			bed.resolve<LeadsDoGerente>(LeadsDoGerente).execute(input, ctx)
		const b02 = (input: object, ctx = corretor) =>
			bed.resolve<LeadsDoCorretor>(LeadsDoCorretor).execute(input, ctx)
		const ids = (l: { leads: { id: string }[] }) => l.leads.map(x => x.id)

		it('sem `pagina`, a primeira, como nos clientes', async () => {
			await semearAsTresCarteiras()
			const doGerente = await a02({})
			expect(doGerente.pagina).toEqual({ atual: 1, porPagina: 10, total: TODOS })
			expect(ids(doGerente)).toEqual(ids(await a02({ pagina: 1 })))
			const dele = await b02({})
			expect(dele.pagina).toEqual({ atual: 1, porPagina: 10, total: DO_CORRETOR })
			expect(ids(dele)).toEqual(ids(await b02({ pagina: 1 })))
		})

		it('o gerente pagina os leads de todos os corretores', async () => {
			const { doCorretor, doOutro, daGerente } = await semearAsTresCarteiras()
			const todos = [...doCorretor.leads, ...doOutro.leads, ...daGerente.leads]
			await confereAsPaginas(pagina => a02({ pagina }), ids, todos)
			// a ordem `RECENTES` também desempata pelo id
			await confereAsPaginas(pagina => a02({ pagina, ordem: 'RECENTES' }), ids, todos, 'id decrescente')
			// a contagem das abas e os indicadores são os da fila, em qualquer página
			const terceira = await a02({ pagina: 3 })
			expect(terceira.contagem.TODOS).toBe(TODOS)
			expect(terceira.indicadores.naFila).toBe(TODOS)
		})

		it('o gerente com o filtro de corretor: o total é o daquele corretor', async () => {
			const { doOutro } = await semearAsTresCarteiras()
			await confereAsPaginas(pagina => a02({ pagina, corretor: OUTRO_CORRETOR }), ids, doOutro.leads)
		})

		it('o corretor pagina só os leads da carteira dele, e o total é o dela', async () => {
			const { doCorretor, doOutro } = await semearAsTresCarteiras()
			await confereAsPaginas(pagina => b02({ pagina }), ids, doCorretor.leads)
			await confereAsPaginas(pagina => b02({ pagina }, outroCorretor), ids, doOutro.leads)
			// a contagem das abas é a da fila dele, em qualquer página
			expect((await b02({ pagina: 2 })).contagem.TODOS).toBe(DO_CORRETOR)
		})

		it('a gerente no modo corretor pagina só os leads dela', async () => {
			const { daGerente } = await semearAsTresCarteiras()
			await confereAsPaginas(pagina => b02({ pagina }, gerenteComoCorretor), ids, daGerente.leads)
		})

		it('com a aba e a busca, o total é o do recorte da lista', async () => {
			const anas = await semear(12, CORRETOR_ID, i => `Ana ${i}`)
			await semear(5, CORRETOR_ID, i => `Bruno ${i}`)
			await semear(4, OUTRO_CORRETOR, i => `Ana de outro ${i}`)
			for (const lida of [
				await b02({ busca: 'ana', pagina: 2 }),
				await a02({ busca: 'ana', corretor: CORRETOR_ID, pagina: 2 }),
			]) {
				expect(lida.pagina).toEqual({ atual: 2, porPagina: 10, total: 12 })
				expect(lida.leads).toHaveLength(2)
				expect(lida.contagem.TODOS).toBe(17)
			}
			// o CPF pelos dígitos, como na B04
			expect((await b02({ busca: '20000000003', pagina: 1 })).leads.map(l => l.id)).toEqual([
				anas.leads[3] as string,
			])
			const noEstado = await b02({ estado: 'CONTATO_PENDENTE', pagina: 1 })
			expect(noEstado.pagina).toEqual({ atual: 1, porPagina: 10, total: 0 })
			expect(noEstado.leads).toEqual([])
		})

		it('o recorte "vencendo o prazo" (125-D): o total e as páginas são só dos vencendo', async () => {
			const vencendo = await semear(12, CORRETOR_ID)
			await semear(9, OUTRO_CORRETOR)
			// parados há 10 dias em CONTATO_PENDENTE: passam do prazo da G05
			await db
				.update(lead)
				.set({ estado: 'CONTATO_PENDENTE', updatedAt: new Date(AGORA.getTime() - 10 * 24 * 3600 * 1000) })
				.where(inArray(lead.id, vencendo.leads))

			await confereAsPaginas(pagina => a02({ pagina, prazo: 'VENCENDO' }), ids, vencendo.leads)
			// a contagem das abas e os indicadores seguem a fila inteira, em qualquer página
			const segunda = await a02({ pagina: 2, prazo: 'VENCENDO' })
			expect(segunda.contagem.TODOS).toBe(21)
			expect(segunda.indicadores.vencendoOPrazo).toBe(12)
			// o par: sem o `prazo`, a fila inteira
			expect((await a02({ pagina: 1 })).pagina.total).toBe(21)
		})

		it('lista vazia: nenhuma linha e total 0', async () => {
			for (const lida of [await a02({ pagina: 1 }), await b02({ pagina: 1 })]) {
				expect(lida.leads).toEqual([])
				expect(lida.pagina).toEqual({ atual: 1, porPagina: 10, total: 0 })
			}
		})

		it('o tamanho não se escolhe, e a página inválida é recusada', async () => {
			await semear(12, CORRETOR_ID)
			for (const porPagina of ['1000', '0', '-5', 'abc'])
				for (const lida of [await a02({ pagina: 1, porPagina }), await b02({ pagina: 1, porPagina })]) {
					expect(lida.leads).toHaveLength(10)
					expect(lida.pagina?.porPagina).toBe(10)
				}
			for (const pagina of ['0', '-1', '1.5', 'abc']) {
				expect(await erroDe(a02({ pagina }))).toBeInstanceOf(ZodError)
				expect(await erroDe(b02({ pagina }))).toBeInstanceOf(ZodError)
			}
			// da URL ela vem como texto
			expect((await b02({ pagina: '2' })).leads).toHaveLength(2)
		})
	})
})

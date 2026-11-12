import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { POR_PAGINA } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente, eventoAuditoria } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarEmpreendimento,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { FilaDeProcessos } from './FilaDeProcessos'
import { TrilhaDeAuditoria } from './TrilhaDeAuditoria'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const AGORA = new Date('2026-10-12T15:00:00-03:00')
/** Todas as linhas no mesmo instante: só o desempate por `id` segura a ordem entre as páginas. */
const MESMO_INSTANTE = new Date('2026-10-10T12:00:00-03:00')
const TOTAL = 120

/**
 * Task 42: as listas que cortavam em 50 sem dizer ganham página numerada e o total do recorte. 120 linhas:
 * páginas de 50, 50 e 20. A A03 e a B04 passaram a 10 por página na task 121 (`LeadsEClientesPaginados.test.ts`).
 */
describe('hub · paginação das listas (task 42)', () => {
	let bed: TestBed

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/** As três páginas e a de depois do fim, com os ids de cada uma. */
	async function paginas<T extends { pagina: { atual: number; porPagina: number; total: number } }>(
		ler: (pagina: number) => Promise<T>,
		ids: (lida: T) => string[],
	) {
		const lidas = await Promise.all([1, 2, 3, 4].map(ler))
		return { lidas, ids: lidas.map(ids) }
	}

	function confereAsPaginas(
		lidas: { pagina: { atual: number; porPagina: number; total: number } }[],
		ids: string[][],
		desempate: 'id crescente' | 'id decrescente',
	) {
		expect(POR_PAGINA).toBe(50)
		expect(ids.map(p => p.length)).toEqual([50, 50, 20, 0])
		expect(lidas.map(l => l.pagina)).toEqual(
			[1, 2, 3, 4].map(atual => ({ atual, porPagina: 50, total: TOTAL })),
		)
		// nenhuma linha repete nem some entre as páginas, mesmo com o mesmo instante em todas
		expect(new Set(ids.flat()).size).toBe(TOTAL)
		// e o desempate é o id: sem ele, o Postgres devolve o empate na ordem que achar, e pode mudar entre
		// duas leituras (o teste de repetição sozinho passava sem o desempate)
		const ordenados = [...ids.flat()].sort()
		expect(ids.flat()).toEqual(desempate === 'id crescente' ? ordenados : ordenados.reverse())
	}

	it('A07: as páginas da fila do correspondente, do mais parado para o menos', async () => {
		const emp = await criarEmpreendimento()
		for (let i = 0; i < TOTAL; i++) {
			const [c] = await db
				.insert(cliente)
				.values({
					id: randomUUID(),
					cpf: String(30000000000 + i),
					nome: `Processo ${i}`,
					corretorId: CORRETOR_ID,
				})
				.returning()
			const n = await criarNegociacao({
				clienteId: c!.id,
				unidadeId: (await criarUnidade(emp.id, { numero: String(1000 + i) })).id,
				corretorId: CORRETOR_ID,
				correspondenteId: CORRESPONDENTE_ID,
			})
			await criarProcesso({
				negociacaoId: n.id,
				abertoPor: CORRESPONDENTE_ID,
				etapa: 'EM_ANALISE',
				atualizadoEm: MESMO_INSTANTE,
			})
		}
		const ler = (pagina: number) =>
			bed.resolve<FilaDeProcessos>(FilaDeProcessos).execute({ pagina }, correspondente)
		const { lidas, ids } = await paginas(ler, l => l.processos.map(p => p.id))
		confereAsPaginas(lidas, ids, 'id crescente')
	})

	it('A12: as páginas da trilha, e o `total` de antes igual ao da página', async () => {
		await db.insert(eventoAuditoria).values(
			Array.from({ length: TOTAL }, () => ({
				id: randomUUID(),
				acao: 'baixar_documento',
				autorTipo: 'SISTEMA' as const,
				entidade: 'documento',
				entidadeId: randomUUID(),
				dados: {},
				em: MESMO_INSTANTE,
			})),
		)
		const ler = (pagina: number) =>
			bed.resolve<TrilhaDeAuditoria>(TrilhaDeAuditoria).execute({ pagina }, gerente)
		const { lidas, ids } = await paginas(ler, l => l.eventos.map(e => e.id))
		confereAsPaginas(lidas, ids, 'id decrescente')
		expect(lidas.map(l => l.total)).toEqual([TOTAL, TOTAL, TOTAL, TOTAL])
	})

	it('página 0, negativa, fracionada ou que não é número é recusada', async () => {
		for (const pagina of ['0', '-1', '1.5', 'abc'])
			expect(
				await erroDe(bed.resolve<TrilhaDeAuditoria>(TrilhaDeAuditoria).execute({ pagina }, gerente)),
			).toBeInstanceOf(ZodError)
		// da URL ela vem como texto
		expect(
			(await bed.resolve<TrilhaDeAuditoria>(TrilhaDeAuditoria).execute({ pagina: '2' }, gerente)).pagina,
		).toEqual({ atual: 2, porPagina: 50, total: 0 })
	})
})

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { PreAnalise } from '@pre-analise/entities'
import { INSTANCE_REGISTRY } from '@pre-analise/registry'
import { db } from '@shared/db/drizzle'
import { criarCliente, criarCorrespondente, TABELAS, TestBed, type TestMode } from '@test/support'
import { sql } from 'drizzle-orm'
import { PreAnaliseRepository } from './PreAnaliseRepository'

const dias = (n: number) => new Date(Date.UTC(2026, 9, n, 12))

/** Espera o banco relatar uma sessão bloqueada por outra (molde `TriarLead.corrida.test.ts`). */
const alguemEsperandoTrava = async (timeoutMs = 5000): Promise<boolean> => {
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

/** O mesmo contrato no `Mock*` e no `Drizzle*`: o mock que diverge do banco faz o teste passar por acidente. */
for (const modo of ['mock', 'integration'] as TestMode[]) {
	describe(`PreAnaliseRepository (${modo})`, () => {
		let bed: TestBed
		let repo: PreAnaliseRepository
		let X: string
		let Y: string

		const cliente = async () => (await criarCliente()).id

		beforeEach(async () => {
			bed = await TestBed.create(modo, { registries: [INSTANCE_REGISTRY], tables: TABELAS })
			await bed.reset()
			repo = bed.resolve(PreAnaliseRepository)
			X = (await criarCorrespondente()).id
			Y = (await criarCorrespondente()).id
		})

		afterEach(async () => {
			await bed.destroy()
		})

		it('salva e lê de volta pelo cliente, com e sem trava', async () => {
			const c = await cliente()
			const pa = PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: dias(1) })
			await repo.save(pa)

			expect((await repo.findDoCliente(c))?.toProps()).toEqual(pa.toProps())
			const travada = await db.transaction(tx => repo.findDoClienteForUpdate(c, tx))
			expect(travada?.toProps()).toEqual(pa.toProps())
			expect(await repo.findDoCliente(await cliente())).toBeNull()
		})

		it('findByIdForUpdate lê pelo id da pré-análise, com trava; o id que não existe volta nulo', async () => {
			const pa = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: null, agora: dias(1) })
			await repo.save(pa)
			await repo.save(PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) }))

			const travada = await db.transaction(tx => repo.findByIdForUpdate(pa.id.value, tx))
			expect(travada?.toProps()).toEqual(pa.toProps())
			expect(await db.transaction(tx => repo.findByIdForUpdate(crypto.randomUUID(), tx))).toBeNull()
		})

		it('save grava as transições sobre a mesma linha', async () => {
			const c = await cliente()
			const pa = PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: dias(1) })
			await repo.save(pa)
			pa.encerrar(dias(2))
			await repo.save(pa)
			pa.reabrir(Y, dias(3))
			await repo.save(pa)

			const lida = await repo.findDoCliente(c)
			expect(lida?.toProps()).toEqual(pa.toProps())
			expect(lida?.reaberturas).toBe(1)
		})

		it('a mutação sem save não aparece na leitura', async () => {
			const c = await cliente()
			const pa = PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: dias(1) })
			await repo.save(pa)
			pa.encerrar(dias(2))

			expect((await repo.findDoCliente(c))?.aberta).toBe(true)
		})

		it('criarSeAusente grava só a primeira do cliente e diz se gravou', async () => {
			const c = await cliente()
			const primeira = PreAnalise.abrir({ clienteId: c, correspondenteId: X, agora: dias(1) })
			const segunda = PreAnalise.abrir({ clienteId: c, correspondenteId: Y, agora: dias(2) })

			expect(await db.transaction(tx => repo.criarSeAusente(primeira, tx))).toBe(true)
			expect(await db.transaction(tx => repo.criarSeAusente(segunda, tx))).toBe(false)
			expect((await repo.findDoCliente(c))?.correspondenteId).toBe(X)
		})

		it('findAbertasDoCorrespondente: só as abertas dele, da mais antiga para a mais nova', async () => {
			const nova = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(5) })
			const antiga = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) })
			const encerrada = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) })
			encerrada.encerrar(dias(2))
			const deOutro = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: Y, agora: dias(1) })
			for (const pa of [nova, antiga, encerrada, deOutro]) await repo.save(pa)

			const abertas = await repo.findAbertasDoCorrespondente(X)

			expect(abertas.map(pa => pa.id.value)).toEqual([antiga.id.value, nova.id.value])
		})

		it('contarAbertasPorCorrespondente: todo id pedido volta, com zero quando não tem nenhuma', async () => {
			const Z = (await criarCorrespondente()).id
			const encerrada = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: Y, agora: dias(1) })
			encerrada.encerrar(dias(2))
			for (const pa of [
				PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) }),
				PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(2) }),
				PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: null, agora: dias(2) }),
				encerrada,
			])
				await repo.save(pa)

			const carga = await repo.contarAbertasPorCorrespondente([X, Y, Z])

			expect([...carga.entries()].sort()).toEqual(
				[
					[X, 2],
					[Y, 0],
					[Z, 0],
				].sort() as [string, number][],
			)
			expect((await repo.contarAbertasPorCorrespondente([])).size).toBe(0)
		})

		it('orfanarAbertasDe: só as abertas dele ficam sem correspondente, na ordem de abertura', async () => {
			const nova = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(5) })
			const antiga = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) })
			const deOutro = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: Y, agora: dias(1) })
			const encerrada = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) })
			encerrada.encerrar(dias(2))
			for (const pa of [nova, antiga, deOutro, encerrada]) await repo.save(pa)

			const orfas = await db.transaction(tx => repo.orfanarAbertasDe(X, tx))

			expect(orfas.map(pa => pa.id.value)).toEqual([antiga.id.value, nova.id.value])
			expect(orfas.every(pa => pa.aberta && pa.correspondenteId === null)).toBe(true)
			expect(await repo.findAbertasDoCorrespondente(X)).toHaveLength(0)
			expect((await repo.findDoCliente(nova.clienteId.value))?.correspondenteId).toBeNull()
			expect((await repo.findDoCliente(deOutro.clienteId.value))?.correspondenteId).toBe(Y)
			// a encerrada guarda quem a analisou: a reabertura confere se ele segue (E-4)
			expect((await repo.findDoCliente(encerrada.clienteId.value))?.correspondenteId).toBe(X)
		})

		it('orfanarAbertasDe duas vezes: a segunda não acha nada', async () => {
			await repo.save(PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) }))

			const primeira = await db.transaction(tx => repo.orfanarAbertasDe(X, tx))
			const segunda = await db.transaction(tx => repo.orfanarAbertasDe(X, tx))

			expect(primeira).toHaveLength(1)
			expect(segunda).toHaveLength(0)
		})

		if (modo === 'integration') {
			it('orfanarAbertasDe espera a escrita em andamento na linha e só tira o que ainda é dele', async () => {
				const pa = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: X, agora: dias(1) })
				await repo.save(pa)

				let soltar: () => void = () => {}
				const segura = new Promise<void>(resolve => {
					soltar = resolve
				})
				let travou: () => void = () => {}
				const travada = new Promise<void>(resolve => {
					travou = resolve
				})
				// outra escrita (a reavaliação que encerra e reabre com Y) trava a linha e a passa a Y
				const outra = db.transaction(async tx => {
					const lida = await repo.findDoClienteForUpdate(pa.clienteId.value, tx)
					travou()
					await segura
					lida?.encerrar(dias(2))
					lida?.reabrir(Y, dias(3))
					if (lida) await repo.save(lida, tx)
				})
				await travada
				const saida = db.transaction(tx => repo.orfanarAbertasDe(X, tx))
				const esperou = await alguemEsperandoTrava()
				soltar()
				expect(esperou).toBe(true)

				await outra
				expect(await saida).toHaveLength(0)
				expect((await repo.findDoCliente(pa.clienteId.value))?.correspondenteId).toBe(Y)
			})
		}
	})
}

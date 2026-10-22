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

		it('atribuirOrfas: só as abertas sem correspondente, na ordem de abertura, e devolve as atribuídas', async () => {
			const orfaNova = PreAnalise.abrir({
				clienteId: await cliente(),
				correspondenteId: null,
				agora: dias(5),
			})
			const orfaAntiga = PreAnalise.abrir({
				clienteId: await cliente(),
				correspondenteId: null,
				agora: dias(1),
			})
			const comDono = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: Y, agora: dias(1) })
			const encerradaOrfa = PreAnalise.abrir({
				clienteId: await cliente(),
				correspondenteId: null,
				agora: dias(1),
			})
			encerradaOrfa.encerrar(dias(2))
			for (const pa of [orfaNova, orfaAntiga, comDono, encerradaOrfa]) await repo.save(pa)

			const atribuidas = await db.transaction(tx => repo.atribuirOrfas(X, tx))

			expect(atribuidas.map(pa => pa.id.value)).toEqual([orfaAntiga.id.value, orfaNova.id.value])
			expect(atribuidas.every(pa => pa.correspondenteId === X)).toBe(true)
			expect((await repo.findDoCliente(comDono.clienteId.value))?.correspondenteId).toBe(Y)
			expect((await repo.findDoCliente(encerradaOrfa.clienteId.value))?.correspondenteId).toBeNull()
			expect((await repo.findAbertasDoCorrespondente(X)).map(pa => pa.id.value)).toEqual([
				orfaAntiga.id.value,
				orfaNova.id.value,
			])
		})

		it('atribuirOrfas duas vezes: a segunda não acha nada, cada órfã tem um dono só', async () => {
			await repo.save(
				PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: null, agora: dias(1) }),
			)

			const primeira = await db.transaction(tx => repo.atribuirOrfas(X, tx))
			const segunda = await db.transaction(tx => repo.atribuirOrfas(Y, tx))

			expect(primeira).toHaveLength(1)
			expect(segunda).toHaveLength(0)
			expect(await repo.findAbertasDoCorrespondente(Y)).toHaveLength(0)
		})

		if (modo === 'integration') {
			it('atribuirOrfas em duas transações ao mesmo tempo: a órfã fica com quem travou primeiro', async () => {
				const orfa = PreAnalise.abrir({ clienteId: await cliente(), correspondenteId: null, agora: dias(1) })
				await repo.save(orfa)

				let soltar: () => void = () => {}
				const segura = new Promise<void>(resolve => {
					soltar = resolve
				})
				let primeiraTravou: () => void = () => {}
				const travou = new Promise<void>(resolve => {
					primeiraTravou = resolve
				})
				const primeira = db.transaction(async tx => {
					const feitas = await repo.atribuirOrfas(X, tx)
					primeiraTravou()
					await segura
					return feitas
				})
				await travou
				const segunda = db.transaction(tx => repo.atribuirOrfas(Y, tx))
				// solta a primeira só depois de o banco relatar a segunda esperando a trava dela
				const esperou = await alguemEsperandoTrava()
				soltar()
				expect(esperou).toBe(true)

				expect((await primeira).map(pa => pa.id.value)).toEqual([orfa.id.value])
				expect(await segunda).toHaveLength(0)
				expect((await repo.findDoCliente(orfa.clienteId.value))?.correspondenteId).toBe(X)
			})
		}
	})
}

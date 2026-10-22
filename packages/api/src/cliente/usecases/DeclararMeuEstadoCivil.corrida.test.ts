import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoCivil } from '@cliente/enums'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { cliente } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { DeclararMeuEstadoCivil } from './DeclararMeuEstadoCivil'

const CTX = { clienteId: CLIENTE_ID }

/**
 * Uma transação de fora que trava o cliente (como o `findByIdForUpdate` da B09), grava o estado civil e só faz o
 * commit quando o teste manda: o PUT do app começa no meio e espera a trava. Devolve o pid dela, para o teste
 * esperar uma sessão parada **nela** (o banco de teste é dividido entre as frentes, cada uma no seu schema).
 */
async function porFora(estadoCivil: EstadoCivil) {
	let travou!: (pid: number) => void
	const travada = new Promise<number>(r => {
		travou = r
	})
	let liberar!: () => void
	const portao = new Promise<void>(r => {
		liberar = r
	})
	const transacao = db.transaction(async tx => {
		await tx.execute(sql`select 1 from cliente where id = ${CLIENTE_ID} for update`)
		await tx.update(cliente).set({ estadoCivil }).where(eq(cliente.id, CLIENTE_ID))
		const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)
		travou(Number(rows[0]?.pid))
		await portao
	})
	const pid = await travada
	return {
		pid,
		commit: async () => {
			liberar()
			await transacao
		},
	}
}

/** Espera até alguma sessão estar parada numa trava da transação `pid` (o "começou no meio"). */
const alguemEsperando = async (pid: number, timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where ${pid}::int = any(pg_blocking_pids(pid))
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(r => setTimeout(r, 25))
	}
	return false
}

const codigoDe = (p: Promise<unknown>) =>
	p.then(
		() => null,
		(erro: { code?: string }) => erro.code ?? String(erro),
	)

/**
 * Task 106, C-D2: a D-10 é conferida **depois** da trava do cliente. Na corrida com o corretor declarando ao mesmo
 * tempo, a trava serializa e a regra vale sobre o que a segunda leitura vê: o valor que o corretor acabou de gravar,
 * não o nulo de antes. Ler o cliente antes da trava aceitaria o PUT fora da renda pelo nulo velho.
 */
describe('DeclararMeuEstadoCivil · corrida com a B09 no Postgres', () => {
	let bed: TestBed
	let usecase: DeclararMeuEstadoCivil
	let jornadas: JornadaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY, NEGOCIACAO_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(DeclararMeuEstadoCivil)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const jornadaEm = async (estado: EstadoJornada) => {
		await jornadas.save(
			Jornada.restore({ id: crypto.randomUUID(), clienteId: CLIENTE_ID, estado, documentosEnviados: 0 }),
		)
	}
	const estadoCivilNoBanco = async () => {
		const [linha] = await db.select().from(cliente).where(eq(cliente.id, CLIENTE_ID))
		return linha?.estadoCivil
	}

	it('na renda e sem negociação: grava sobre o CASADO que o corretor acabou de gravar, com o de certo', async () => {
		await jornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES)

		const corretor = await porFora(EstadoCivil.CASADO)
		const resultado = codigoDe(usecase.execute({ estadoCivil: EstadoCivil.SOLTEIRO }, CTX))
		expect(await alguemEsperando(corretor.pid)).toBe(true)
		await corretor.commit()

		expect(await resultado).toBeNull()
		expect(await estadoCivilNoBanco()).toBe('SOLTEIRO')
		expect((await eventosDe('declarar_estado_civil')).map(e => e.dados)).toEqual([
			{ de: 'CASADO', para: 'SOLTEIRO' },
		])
	})

	it('fora da renda: 409 sobre o CASADO que o corretor acabou de gravar, e nada muda', async () => {
		await jornadaEm(EstadoJornada.EM_ANALISE)

		const corretor = await porFora(EstadoCivil.CASADO)
		const resultado = codigoDe(usecase.execute({ estadoCivil: EstadoCivil.SOLTEIRO }, CTX))
		expect(await alguemEsperando(corretor.pid)).toBe(true)
		await corretor.commit()

		expect(await resultado).toBe('ESTADO_CIVIL_JA_DECLARADO')
		expect(await estadoCivilNoBanco()).toBe('CASADO')
		expect(await eventosDe('declarar_estado_civil')).toHaveLength(0)
	})
})

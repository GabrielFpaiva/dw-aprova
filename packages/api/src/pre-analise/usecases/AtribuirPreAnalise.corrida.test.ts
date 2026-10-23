import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { PreAnalise } from '@pre-analise/entities'
import { INSTANCE_REGISTRY } from '@pre-analise/registry'
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	criarCliente,
	criarCorrespondente,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { AtribuirPreAnalise } from './AtribuirPreAnalise'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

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

const codigoDe = (erro: unknown) => (erro as { code?: string } | null)?.code

/**
 * C-E19 e E-9: a atribuição do Gerente lê o destino com `for share` antes de travar a pré-análise, e reconfere a
 * pré-análise sob a trava. Duas atribuições: uma vale. A saída do correspondente (`usuario` exclusivo → `pre_analise`)
 * e a reavaliação (`usuario` → `pre_analise`) seguem a mesma ordem: sem deadlock, sem 500.
 */
describe('AtribuirPreAnalise · corrida · Postgres', () => {
	let bed: TestBed
	let preAnalises: PreAnaliseRepository
	let pa: PreAnalise

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		preAnalises = bed.resolve(PreAnaliseRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = await criarCliente()
		pa = PreAnalise.abrir({ clienteId: cliente.id, correspondenteId: null, agora: new Date() })
		await preAnalises.save(pa)
	})

	afterAll(() => bed.destroy())

	const atribuir = (correspondenteId: string) =>
		tryCatchAsync(() =>
			bed
				.resolve<AtribuirPreAnalise>(AtribuirPreAnalise)
				.execute({ id: pa.id.value, correspondenteId }, gerente),
		)

	// a mesma conta de Gerente nas duas: o que se mede é a corrida das duas transações, não quem é o autor
	it('duas atribuições ao mesmo tempo: uma vale, a outra é PRE_ANALISE_JA_ATRIBUIDA', async () => {
		const outro = await criarCorrespondente()

		const [a, b] = await Promise.all([atribuir(CORRESPONDENTE_ID), atribuir(outro.id)])

		const resultados = [a, b]
		expect(resultados.filter(r => r.error === null)).toHaveLength(1)
		expect(resultados.filter(r => codigoDe(r.error) === 'PRE_ANALISE_JA_ATRIBUIDA')).toHaveLength(1)
		const vencedor = a.error === null ? CORRESPONDENTE_ID : outro.id
		expect((await preAnalises.findDoCliente(pa.clienteId.value))?.correspondenteId).toBe(vencedor)
		const eventos = await eventosDe('atribuir_pre_analise')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]?.dados).toMatchObject({ preAnalise: { correspondenteDepois: vencedor } })
	})

	it('a atribuição que começa no meio da saída do destino espera, e depois é CORRESPONDENTE_INVALIDO', async () => {
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)

		let atribuicao: Promise<{ error: unknown }> = Promise.resolve({ error: null })
		const saida = tryCatchAsync(() =>
			db.transaction(async tx => {
				// a ordem da `DesativarUsuario`: trava quem sai, e só depois tira as pré-análises dele
				await usuarios.findByIdTravado(CORRESPONDENTE_ID, tx)
				atribuicao = atribuir(CORRESPONDENTE_ID)
				expect(await alguemEsperandoTrava()).toBe(true)
				await preAnalises.orfanarAbertasDe(CORRESPONDENTE_ID, tx)
				await tx.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			}),
		)

		expect((await saida).error).toBeNull()
		expect(codigoDe((await atribuicao).error)).toBe('CORRESPONDENTE_INVALIDO')
		const lida = await preAnalises.findDoCliente(pa.clienteId.value)
		expect(lida?.correspondenteId).toBeNull()
		expect(lida?.aberta).toBe(true)
		expect(await eventosDe('atribuir_pre_analise')).toHaveLength(0)
	})

	it('a atribuição que chega com a reavaliação segurando a pré-análise espera, e reconfere: PRE_ANALISE_JA_ATRIBUIDA', async () => {
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)
		const outro = await criarCorrespondente()

		let atribuicao: Promise<{ error: unknown }> = Promise.resolve({ error: null })
		const reavaliacao = tryCatchAsync(() =>
			db.transaction(async tx => {
				// a ordem da `reavaliarPreAnalise` que dá dono à órfã: o escolhido com `for share`, depois a pré-análise
				await usuarios.findByIdCompartilhado(outro.id, tx)
				const travada = await preAnalises.findByIdForUpdate(pa.id.value, tx)
				atribuicao = atribuir(CORRESPONDENTE_ID)
				expect(await alguemEsperandoTrava()).toBe(true)
				travada?.atribuir(outro.id)
				if (travada) await preAnalises.save(travada, tx)
			}),
		)

		expect((await reavaliacao).error).toBeNull()
		expect(codigoDe((await atribuicao).error)).toBe('PRE_ANALISE_JA_ATRIBUIDA')
		expect((await preAnalises.findDoCliente(pa.clienteId.value))?.correspondenteId).toBe(outro.id)
		expect(await eventosDe('atribuir_pre_analise')).toHaveLength(0)
	})
})

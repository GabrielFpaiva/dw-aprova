import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { Mes } from '@meta/objects'
import { INSTANCE_REGISTRY } from '@meta/registry'
import { MetaDeVendaRepository } from '@meta/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import { DefinirMeta } from './DefinirMeta'

const gerente: ExecutionContext = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor: ExecutionContext = {
	usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR },
}

/** O mês que vem está sempre aberto, seja qual for o dia em que o teste roda. */
const ABERTO = Mes.doInstante(new Date()).seguinte().texto
const ENCERRADO = '2020-01'

describe('DefinirMeta · a meta de vendas do corretor no mês', () => {
	let bed: TestBed
	let metas: MetaDeVendaRepository
	const definir = (
		entrada: { corretorId?: string; mes?: string; quantidade: number | null },
		ctx = gerente,
	) =>
		bed.resolve<DefinirMeta>(DefinirMeta).execute({ corretorId: CORRETOR_ID, mes: ABERTO, ...entrada }, ctx)
	const gravada = async () => (await metas.doCorretorNoMes(CORRETOR_ID, Mes.de(ABERTO)))?.quantidade ?? null

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [EQUIPE_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		metas = bed.resolve(MetaDeVendaRepository)
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('o Gerente define: a meta fica gravada e a resposta a devolve', async () => {
		const saida = await definir({ quantidade: 4 })

		expect(saida).toEqual({ corretorId: CORRETOR_ID, mes: ABERTO, quantidade: 4 })
		expect(await gravada()).toBe(4)
	})

	it('definir de novo muda a quantidade; nulo tira a meta', async () => {
		await definir({ quantidade: 4 })
		await definir({ quantidade: 6 })
		expect(await gravada()).toBe(6)

		expect(await definir({ quantidade: null })).toEqual({
			corretorId: CORRETOR_ID,
			mes: ABERTO,
			quantidade: null,
		})
		expect(await gravada()).toBeNull()
	})

	it('cada mudança vai para a auditoria com o antes e o depois', async () => {
		await definir({ quantidade: 4 })
		await definir({ quantidade: 6 })
		await definir({ quantidade: null })

		const eventos = await eventosDe('definir_meta')
		expect(eventos.map(e => e.dados)).toEqual([
			{ corretorId: CORRETOR_ID, mes: ABERTO, de: null, para: 4 },
			{ corretorId: CORRETOR_ID, mes: ABERTO, de: 4, para: 6 },
			{ corretorId: CORRETOR_ID, mes: ABERTO, de: 6, para: null },
		])
		expect(eventos[0]).toMatchObject({
			autorId: ADMIN_ID,
			entidade: 'usuario',
			entidadeId: CORRETOR_ID,
			clienteId: null,
		})
	})

	/** Como o Salvar sem mudança da G05: toda escrita deixa evento, e a que não muda nada é recusada. */
	it('repetir o que está gravado: META_SEM_MUDANCA, sem evento', async () => {
		await definir({ quantidade: 4 })

		expect((await erroDe(definir({ quantidade: 4 }))).code).toBe('META_SEM_MUDANCA')
		await definir({ quantidade: null })
		expect((await erroDe(definir({ quantidade: null }))).code).toBe('META_SEM_MUDANCA')
		expect(await eventosDe('definir_meta')).toHaveLength(2)
	})

	it('só o Gerente define', async () => {
		expect((await erroDe(definir({ quantidade: 4 }, corretor))).code).toBe('NAO_AUTORIZADO')
		expect(await gravada()).toBeNull()
	})

	it('mês que já acabou: META_DE_MES_ENCERRADO, e nada muda', async () => {
		expect((await erroDe(definir({ quantidade: 4, mes: ENCERRADO }))).code).toBe('META_DE_MES_ENCERRADO')
		expect(await eventosDe('definir_meta')).toHaveLength(0)
	})

	it('quantidade fora de 1 a 999, ou mês fora do formato, nem chega à entidade', async () => {
		for (const entrada of [
			{ quantidade: 0 },
			{ quantidade: 1000 },
			{ quantidade: 2.5 },
			{ quantidade: 3, mes: '2026-13' },
		]) {
			expect(await erroDe(definir(entrada))).toBeInstanceOf(ZodError)
		}
	})

	it('quem não é corretor não tem meta: CORRETOR_NAO_ENCONTRADO', async () => {
		for (const corretorId of [CORRESPONDENTE_ID, ADMIN_ID, '00000000-0000-4000-8000-000000000000']) {
			expect((await erroDe(definir({ corretorId, quantidade: 3 }))).code).toBe('CORRETOR_NAO_ENCONTRADO')
		}
	})

	/** O desativado não recebe meta nova, mas a que ficou pode sair (e o painel deixa de mostrá-lo). */
	it('corretor desativado: CORRETOR_INATIVO ao definir; tirar a meta dele pode', async () => {
		await definir({ quantidade: 4 })
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))

		expect((await erroDe(definir({ quantidade: 5 }))).code).toBe('CORRETOR_INATIVO')
		await definir({ quantidade: null })
		expect(await gravada()).toBeNull()
	})
})

import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@dispositivo/registry'
import { db } from '@shared/db/drizzle'
import { dispositivoDaEquipe } from '@shared/db/drizzle/schema'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { DispositivoDaEquipeRepository } from './DispositivoDaEquipeRepository'

describe('DispositivoDaEquipeRepository (Postgres)', () => {
	let bed: TestBed
	let repo: DispositivoDaEquipeRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		repo = bed.resolve(DispositivoDaEquipeRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('registra e lista só os aparelhos do usuário', async () => {
		expect(await repo.registrar(CORRETOR_ID, 't1', 'IOS')).toBe(false)
		await repo.registrar(OUTRO_CORRETOR, 't2', 'ANDROID')

		const meus = await repo.doUsuario(CORRETOR_ID)
		expect(meus.map(d => d.token)).toEqual(['t1'])
		expect(meus[0]).toMatchObject({ usuarioId: CORRETOR_ID, plataforma: 'IOS' })
	})

	it('o mesmo token em outro usuário reaponta, sem linha nova, e devolve true', async () => {
		await repo.registrar(CORRETOR_ID, 't1', 'IOS')
		expect(await repo.registrar(OUTRO_CORRETOR, 't1', 'IOS')).toBe(true)

		expect(await repo.doUsuario(CORRETOR_ID)).toHaveLength(0)
		expect(await repo.doUsuario(OUTRO_CORRETOR)).toHaveLength(1)
		expect(await db.select().from(dispositivoDaEquipe)).toHaveLength(1)
	})

	it('remover só apaga o aparelho do próprio usuário', async () => {
		await repo.registrar(CORRETOR_ID, 't1', 'WEB')

		expect(await repo.remover(OUTRO_CORRETOR, 't1')).toBeNull()
		expect(await repo.doUsuario(CORRETOR_ID)).toHaveLength(1)

		expect((await repo.remover(CORRETOR_ID, 't1'))?.plataforma).toBe('WEB')
		expect(await repo.doUsuario(CORRETOR_ID)).toHaveLength(0)
	})

	it('descartar apaga pelo token, de quem for', async () => {
		await repo.registrar(CORRETOR_ID, 't1', 'WEB')
		await repo.descartar('t1')

		expect(await repo.doUsuario(CORRETOR_ID)).toHaveLength(0)
	})

	it('poda os de visto_em mais antigo e só os do usuário', async () => {
		for (let i = 1; i <= 4; i += 1) {
			await repo.registrar(CORRETOR_ID, `t${i}`, 'ANDROID')
			await db
				.update(dispositivoDaEquipe)
				.set({ vistoEm: new Date(Date.UTC(2026, 0, i)) })
				.where(eq(dispositivoDaEquipe.token, `t${i}`))
		}
		await repo.registrar(OUTRO_CORRETOR, 'x1', 'ANDROID')

		expect(await repo.podarExcedentes(CORRETOR_ID, 2)).toBe(2)

		expect((await repo.doUsuario(CORRETOR_ID)).map(d => d.token).sort()).toEqual(['t3', 't4'])
		expect(await repo.doUsuario(OUTRO_CORRETOR)).toHaveLength(1)
	})
})

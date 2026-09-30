import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { db } from '@shared/db/drizzle'
import { ADMIN_ID, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { sql } from 'drizzle-orm'
import { buscarPerfilNoBanco } from './buscarPerfilNoBanco'
import { Papel } from './Papel'

/**
 * Task 59: a 0047 vai ao banco à mão, depois do deploy da API. Nessa janela a linha ainda diz
 * `DONO`, e a API nova precisa ler o Gerente nela — senão o Gerente fica fora do Hub até a migration.
 */
describe('buscarPerfilNoBanco', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('lê o papel da linha', async () => {
		expect(await buscarPerfilNoBanco(ADMIN_ID)).toEqual({ papel: Papel.GERENTE, ativo: true })
	})

	it('a linha que ainda diz DONO (antes da 0047) é o Gerente', async () => {
		await db.execute(sql`update usuario set papel = 'DONO' where id = ${ADMIN_ID}`)
		expect(await buscarPerfilNoBanco(ADMIN_ID)).toEqual({ papel: Papel.GERENTE, ativo: true })
	})

	it('papel desconhecido nega o acesso', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_IMOVEIS' where id = ${ADMIN_ID}`)
		expect(await buscarPerfilNoBanco(ADMIN_ID)).toBeNull()
	})
})

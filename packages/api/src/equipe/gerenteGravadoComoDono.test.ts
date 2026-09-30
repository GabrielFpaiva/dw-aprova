import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository } from '@equipe/repositories'
import { EditarPermissoes, ListarEquipe, MeuPerfil } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, CORRETOR_ID, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { sql } from 'drizzle-orm'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/**
 * Task 59: a 0048 vai ao banco à mão, e a API nova pode subir antes dela. Nessa janela a linha do
 * Gerente ainda diz `DONO` — e o Gerente entra (`buscarPerfilNoBanco`), então o resto da equipe tem de
 * lê-lo como Gerente também, ou a raiz do Hub quebra e as travas do último Gerente somem.
 */
describe('equipe · a linha do Gerente que ainda diz DONO', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await db.execute(sql`update usuario set papel = 'DONO' where id = ${ADMIN_ID}`)
	})
	afterAll(() => bed.destroy())

	it('GET /equipe/me responde GERENTE', async () => {
		const perfil = await bed.resolve<MeuPerfil>(MeuPerfil).execute({}, gerente)
		expect(perfil.papel).toBe(Papel.GERENTE)
	})

	it('a A11 lista o Gerente, como GERENTE', async () => {
		const { equipe } = await bed.resolve<ListarEquipe>(ListarEquipe).execute({}, gerente)
		expect(equipe.find(p => p.id === ADMIN_ID)?.papel).toBe(Papel.GERENTE)
	})

	it('o único Gerente não se rebaixa', async () => {
		const { error } = await tryCatchAsync(() =>
			bed
				.resolve<EditarPermissoes>(EditarPermissoes)
				.execute({ id: ADMIN_ID, papel: Papel.CORRETOR }, gerente),
		)
		expect((error as BaseError).code).toBe('ULTIMO_GERENTE')
	})

	it('dois Gerentes, um DONO e um GERENTE, contam como dois', async () => {
		await db.execute(sql`update usuario set papel = 'GERENTE' where id = ${CORRETOR_ID}`)
		await bed
			.resolve<EditarPermissoes>(EditarPermissoes)
			.execute({ id: CORRETOR_ID, papel: Papel.CORRETOR }, gerente)
		const { rows } = await db.execute<{ papel: string }>(
			sql`select papel from usuario where id = ${CORRETOR_ID}`,
		)
		expect(rows[0]?.papel).toBe('CORRETOR')
	})

	it('o convite DONO é lido como GERENTE', async () => {
		const hash = 'c'.repeat(64)
		await db.execute(sql`
			insert into convite (id, nome, email, papel, token_hash, expira_em, criado_por)
			values (gen_random_uuid(), 'Nova', 'nova@dw.com', 'DONO', ${hash}, now() + interval '1 day', ${ADMIN_ID})`)
		const convite = await bed.resolve<ConviteRepository>(ConviteRepository).findByTokenHash(hash)
		expect(convite?.papel).toBe(Papel.GERENTE)
	})
})

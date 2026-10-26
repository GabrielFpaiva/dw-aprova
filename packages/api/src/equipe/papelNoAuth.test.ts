import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { EditarPermissoes } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { ADMIN_ID, CORRETOR_ID, semearEquipeCompleta, soCom, TABELAS, TestBed } from '@test/support'
import { sql } from 'drizzle-orm'

const auth = await soCom('schema auth', import.meta.path)

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const papelNoAuth = async (id: string) =>
	(
		await db.execute<{ papel: string }>(
			sql`select raw_app_meta_data->>'papel' as papel from auth.users where id = ${id}`,
		)
	).rows[0]?.papel

/**
 * O `verifyToken` recusa token cujo claim de papel não é conhecido, antes de o banco dizer o papel
 * que vale. Então o claim no Auth acompanha o `usuario` a cada troca (migration 0037) — é o que
 * deixa voltar ao Hub a conta antiga `ADMIN_IMOVEIS` que ganhou papel atual e foi reativada.
 */
auth.describe('o papel no Auth acompanha o usuario', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('a conta antiga ADMIN_IMOVEIS ganha papel atual, volta ativa, e o claim diz o papel novo', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_IMOVEIS', ativo = false where id = ${CORRETOR_ID}`)
		await db.execute(sql`
			update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"papel":"ADMIN_IMOVEIS"}'::jsonb
			where id = ${CORRETOR_ID}`)

		await bed
			.resolve<EditarPermissoes>(EditarPermissoes)
			.execute({ id: CORRETOR_ID, papel: Papel.CORRETOR }, gerente)

		expect(await papelNoAuth(CORRETOR_ID)).toBe('CORRETOR')
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)
		const reativado = (await usuarios.findById(CORRETOR_ID)) as Usuario
		reativado.reativar()
		expect(reativado.ativo).toBe(true)
	})
})

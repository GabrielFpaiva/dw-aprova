import { expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { soCom } from '@test/support/recursos'
import { Papel } from './Papel'
import { SupabaseContasDeAcesso } from './SupabaseContasDeAcesso'

/**
 * Contra o Auth do `supabase start`, como o teste do storage faz com o bucket. É o único
 * lugar onde a Admin API é exercitada de verdade — o mock não prova formato de requisição
 * nem tradução de erro, que é justamente onde uma integração quebra.
 *
 * O e-mail é aleatório porque `auth.users` não entra no `TABELAS` do `reset()`: a conta
 * criada aqui sobrevive à suíte, e reusar um endereço fixo faria a segunda execução falhar
 * por resíduo da primeira.
 */
const emailNovo = () => `teste-${randomUUID()}@dwimoveisjp.com.br`
const SENHA = 'uma-senha-bem-comprida-1234'
const supabase = await soCom(['Supabase local', 'schema auth'], import.meta.path)

supabase.describe('SupabaseContasDeAcesso', () => {
	it('cria a conta e devolve o id que vira o id do usuário', async () => {
		const contas = new SupabaseContasDeAcesso()

		const id = await contas.criar({ email: emailNovo(), senha: SENHA, papel: Papel.CORRETOR })

		expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
	})

	/** A conta criada tem que servir de FK para `usuario`, senão o aceite do convite quebra. */
	it('a conta criada existe em auth.users', async () => {
		const contas = new SupabaseContasDeAcesso()
		const id = await contas.criar({ email: emailNovo(), senha: SENHA, papel: Papel.CORRETOR })

		const { db } = await import('@shared/db/drizzle')
		const { sql } = await import('drizzle-orm')
		const linhas = await db.execute(sql`select id from auth.users where id = ${id}`)

		expect(linhas.rows).toHaveLength(1)
	})

	/**
	 * `verifyToken` lê o papel de `app_metadata` (não da tabela `usuario`) — sem isto gravado
	 * no Auth, o primeiro login da conta recém-criada cai anônimo em qualquer rota protegida.
	 */
	it('grava o papel em app_metadata, de onde verifyToken lê', async () => {
		const contas = new SupabaseContasDeAcesso()
		const id = await contas.criar({ email: emailNovo(), senha: SENHA, papel: Papel.GERENTE })

		const { db } = await import('@shared/db/drizzle')
		const { sql } = await import('drizzle-orm')
		const linhas = await db.execute(sql`select raw_app_meta_data from auth.users where id = ${id}`)

		expect((linhas.rows[0] as { raw_app_meta_data: { papel?: string } }).raw_app_meta_data.papel).toBe(
			Papel.GERENTE,
		)
	})

	it('e-mail repetido vira erro de negócio, não 500', async () => {
		const contas = new SupabaseContasDeAcesso()
		const email = emailNovo()
		await contas.criar({ email, senha: SENHA, papel: Papel.CORRETOR })

		const { error } = await tryCatchAsync(() => contas.criar({ email, senha: SENHA, papel: Papel.CORRETOR }))

		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
	})
})

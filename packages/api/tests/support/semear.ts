import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, usuario } from '@shared/db/drizzle/schema'
import { sql } from 'drizzle-orm'

export const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
export const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

export const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

/**
 * As tabelas que o `reset()` trunca, na ordem das dependentes para as dependências. O
 * TRUNCATE é CASCADE, então a ordem não é obrigatória — está explícita para quem lê.
 */
export const TABELAS = ['redistribuicao', 'convite', 'lead', 'jornada', 'cliente', 'usuario']

/**
 * `cliente.corretor_id` e `lead.liberado_por` têm FK para `usuario`, então todo teste que
 * grava carteira ou liberação precisa que esses dois existam de verdade.
 *
 * `usuario.id` por sua vez tem FK para `auth.users` (migration 0003) neste ambiente, que
 * roda o stack completo do Supabase. `auth.users` não está no `TABELAS` — não é truncada a
 * cada teste — então a linha em `auth.users` é semeada uma vez e ignorada nas chamadas
 * seguintes, enquanto `usuario` é recriada a cada `reset()`.
 */
export async function semearCorretores(): Promise<void> {
	await db.execute(sql`
		insert into auth.users (id) values (${CORRETOR_ID}), (${OUTRO_CORRETOR})
		on conflict (id) do nothing
	`)

	await db.insert(usuario).values([
		{
			id: CORRETOR_ID,
			nome: 'Corretor de Teste',
			email: 'corretor@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
		{
			id: OUTRO_CORRETOR,
			nome: 'Outro Corretor',
			email: 'outro@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
	])
}

/**
 * Desde a migration 0007, `jornada.cliente_id` referencia `cliente`. Todo teste que grava
 * jornada precisa que a pessoa exista antes — não dá mais para inventar um uuid.
 */
export async function semearCliente(id = CLIENTE_ID, cpf = '52998224725'): Promise<string> {
	await db.insert(cliente).values({ id, cpf })
	return id
}

/**
 * A página que os testes usam quando o assunto não é paginação: grande o bastante para
 * caber tudo que a suíte insere, e explícita para o teste não depender do default do
 * schema — se o default mudar, os testes que só querem "a lista toda" não mudam junto.
 */
export const PAGINA_INTEIRA = { limite: 200, offset: 0 } as const

/**
 * `usuario.id` referencia `auth.users` (migration 0003). Todo teste que insere alguém na
 * equipe precisa da conta do outro lado — `auth.users` não está em `TABELAS`, então a linha
 * sobrevive ao `reset()` e o `on conflict` cobre a reinserção.
 */
export async function semearContaDeAcesso(id: string): Promise<string> {
	await db.execute(sql`insert into auth.users (id) values (${id}) on conflict (id) do nothing`)
	return id
}

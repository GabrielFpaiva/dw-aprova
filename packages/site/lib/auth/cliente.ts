import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Client singleton do Supabase Auth — só para o browser (client components das 5 telas de
 * autenticação do Hub, task 5 de
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md).
 *
 * Login, MFA e recuperação de senha são 100% client-side contra o Supabase Auth — a API do
 * backend (packages/api) nunca participa desses três fluxos, só valida o JWT resultante
 * depois (ver docs/superpowers/specs/2026-09-09-usuario-e-equipe-design.md). Este módulo é
 * o wrapper fino sobre o `@supabase/supabase-js` que as telas consomem.
 *
 * `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` são públicas de propósito — a
 * anon key não abre nada que a RLS do projeto não libere. Ver packages/site/.env.example.
 */
let clienteSingleton: SupabaseClient | undefined

export function obterClienteAuth(): SupabaseClient {
	if (clienteSingleton) return clienteSingleton

	const url = process.env.NEXT_PUBLIC_SUPABASE_URL
	const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

	if (!url || !chave) {
		throw new Error(
			'NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY precisam estar definidas — ver packages/site/.env.example.',
		)
	}

	clienteSingleton = createClient(url, chave)
	return clienteSingleton
}

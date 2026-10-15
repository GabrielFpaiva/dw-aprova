import 'reflect-metadata'
import { hostNaoLocal } from './travaDeBanco'

process.env.NODE_ENV ??= 'test'

/**
 * TRAVA DE BANCO (2026-09-21). A bateria começa cada teste com `TRUNCATE ... CASCADE`, e o `nx`
 * injeta o `.env` da RAIZ nas tasks — onde `DATABASE_URL` aponta para o Supabase remoto. Rodar
 * `bun run test` da raiz, portanto, truncava o banco remoto; foi o que aconteceu naquele dia.
 *
 * O `??=` abaixo não protege: se a variável já vem do `.env`, ela vence. Então o teste recusa
 * qualquer host que não seja local, em vez de confiar em quem chamou.
 */
// Os hosts aceitos e a conferência de cada um moram em `travaDeBanco.ts`, para o teste dela.

/**
 * A única exceção: um Postgres compartilhado onde o projeto tem schema próprio (sem Docker na
 * máquina). Vale só com `TESTE_NA_NUVEM=1` E a URL fixando `search_path` num schema que não é
 * `public` — o TRUNCATE sem qualificação cai nesse schema e em nenhum outro. Migrar o schema:
 * `scripts/migrar-no-schema.ts`.
 */
function schemaProprioNaNuvem(valor: string): boolean {
	if (process.env.TESTE_NA_NUVEM !== '1') return false
	const schema = decodeURIComponent(valor).match(/search_path=([a-z_][a-z0-9_]*)/)?.[1]
	return schema !== undefined && schema !== 'public'
}

function exigirLocal(variavel: 'DATABASE_URL' | 'SUPABASE_URL', oQueFaz: string): void {
	const valor = process.env[variavel]
	if (!valor) return
	const host = hostNaoLocal(valor)
	if (host === undefined) return
	if (variavel === 'DATABASE_URL' && schemaProprioNaNuvem(valor)) return
	throw new Error(
		`A bateria ${oQueFaz} e ${variavel} aponta para ${host || '(sem host)'}, que não é local. ` +
			'Rode os testes de dentro de packages/api (sem o .env da raiz) ou exporte as URLs locais.',
	)
}

exigirLocal('DATABASE_URL', 'TRUNCA as tabelas')
// O mesmo vale para a auth: os testes de conta criam usuário de verdade em `auth.users`.
exigirLocal('SUPABASE_URL', 'cria conta de teste')
process.env.DATABASE_URL ??= 'postgres://postgres:postgres@127.0.0.1:5437/postgres'
process.env.AUTH_JWT_SECRET ??= 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
process.env.CLIENTE_TOKEN_SECRET ??= 'segredo-de-teste-do-token-de-cliente-com-tamanho-para-hmac'
process.env.IDENTIFICACAO_PEPPER ??= 'pepper-de-teste-da-identificacao-com-tamanho-para-hmac'
// As rotas do app abertas na bateria; o teste da porta fechada (`PortaDoApp.http.test.ts`) troca. Imposto,
// e não `??=`: o `.env.example` traz `false`, e um `.env` copiado dele fecharia as rotas de outros testes.
process.env.APP_DO_CLIENTE_ABERTO = 'true'

// Storage local do Supabase CLI. Os valores sao os mesmos em toda maquina e so existem
// dentro do `supabase start`, entao sao default e nao segredo.
process.env.SUPABASE_URL ??= 'http://127.0.0.1:54321'
process.env.SUPABASE_SERVICE_ROLE_KEY ??=
	'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
process.env.SUPABASE_BUCKET_DOCUMENTOS ??= 'documentos'
process.env.SUPABASE_BUCKET_COPIAS ??= 'copias-titular'

import 'reflect-metadata'

process.env.NODE_ENV ??= 'test'
process.env.DATABASE_URL ??= 'postgres://postgres:postgres@127.0.0.1:5437/postgres'
process.env.AUTH_JWT_SECRET ??= 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
process.env.CLIENTE_TOKEN_SECRET ??= 'segredo-de-teste-do-token-de-cliente-com-tamanho-para-hmac'

// Storage local do Supabase CLI. Os valores sao os mesmos em toda maquina e so existem
// dentro do `supabase start`, entao sao default e nao segredo.
process.env.SUPABASE_URL ??= 'http://127.0.0.1:54321'
process.env.SUPABASE_SERVICE_ROLE_KEY ??=
	'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
process.env.SUPABASE_BUCKET_DOCUMENTOS ??= 'documentos'

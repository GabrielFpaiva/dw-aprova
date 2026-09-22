/**
 * Cria um usuário do Hub para testar as telas de acesso (login, 2FA, área protegida).
 *
 * Faz o mesmo que o aceite de convite: conta em `auth.users` (com `app_metadata.papel`) e o
 * perfil em `public.usuario` com o mesmo id.
 *
 * Uso, a partir de `packages/api`:
 *   bun --env-file=../../.env scripts/seed-usuario-teste.ts
 *   bun --env-file=../../.env scripts/seed-usuario-teste.ts outro@teste.dev 'SenhaMock#12345' ADMIN_GERAL
 *
 * Aponta para o Supabase do `.env`. Se for o de produção, use um e-mail claramente de teste
 * e apague depois: `DELETE FROM auth.users WHERE email = '...'` (o perfil cai em cascata).
 */
import pg from 'pg'

const [email = 'teste.hub@dwaprova.dev', senha = 'SenhaMock#12345', papel = 'ADMIN_GERAL'] =
	process.argv.slice(2)
const PAPEIS = ['CORRETOR', 'CORRESPONDENTE', 'ADMIN_IMOVEIS', 'ADMIN_GERAL']

if (!PAPEIS.includes(papel)) throw new Error(`Papel inválido: ${papel}. Use um de ${PAPEIS.join(', ')}`)
if (senha.length < 12) throw new Error('A senha precisa ter no mínimo 12 caracteres')

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL } = process.env
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !DATABASE_URL) {
	throw new Error(
		'Defina SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e DATABASE_URL (rode com --env-file=../../.env)',
	)
}

const resposta = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/admin/users`, {
	method: 'POST',
	headers: {
		apikey: SUPABASE_SERVICE_ROLE_KEY,
		authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
		'content-type': 'application/json',
	},
	body: JSON.stringify({ email, password: senha, email_confirm: true, app_metadata: { papel } }),
})

const corpo = (await resposta.json().catch(() => ({}))) as { id?: string; msg?: string; error_code?: string }

if (!resposta.ok || !corpo.id) {
	const jaExiste = `${corpo.error_code ?? ''} ${corpo.msg ?? ''}`.toLowerCase().includes('exists')
	throw new Error(
		jaExiste
			? `${email} já existe no Auth. Apague antes ou use outro e-mail.`
			: `Falha no Auth: ${resposta.status} ${JSON.stringify(corpo)}`,
	)
}

const db = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } })
await db.connect()
await db.query(
	`INSERT INTO public.usuario (id, nome, email, papel) VALUES ($1, $2, $3, $4)
	 ON CONFLICT (id) DO UPDATE SET papel = EXCLUDED.papel, ativo = true`,
	[corpo.id, 'Usuário de Teste', email, papel],
)
await db.end()

console.log(`Usuário criado: ${email} (${papel}) id=${corpo.id}`)
console.log('Entre em http://localhost:3000/dwhub/login e digite a senha você mesmo.')

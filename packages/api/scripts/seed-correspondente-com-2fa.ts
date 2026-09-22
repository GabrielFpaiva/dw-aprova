/**
 * Cria (ou reaproveita) um usuário de teste com papel CORRESPONDENTE e já ativa o 2FA TOTP
 * nele, sem precisar de celular: implementa o algoritmo TOTP (RFC 6238) para calcular o
 * código de 6 dígitos a partir do segredo que o próprio Supabase devolve no enroll.
 *
 * Uso, a partir de `packages/api`:
 *   bun --env-file=../../.env scripts/seed-correspondente-com-2fa.ts
 *   bun --env-file=../../.env scripts/seed-correspondente-com-2fa.ts outro@teste.dev 'SenhaMock#12345'
 */
import { createHmac } from 'node:crypto'
import pg from 'pg'

const [email = 'correspondente@teste.dev', senha = 'SenhaMock#12345'] = process.argv.slice(2)
const papel = 'CORRESPONDENTE'

if (senha.length < 12) throw new Error('A senha precisa ter no mínimo 12 caracteres')

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL } = process.env
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !DATABASE_URL) {
	throw new Error(
		'Defina SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e DATABASE_URL (rode com --env-file=../../.env)',
	)
}

const baseUrl = SUPABASE_URL.replace(/\/+$/, '')
const anonHeaders = { apikey: SUPABASE_SERVICE_ROLE_KEY, 'content-type': 'application/json' }

function base32Decode(base32: string): Buffer {
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
	let bits = ''
	for (const char of base32.replace(/=+$/, '').toUpperCase()) {
		const val = alphabet.indexOf(char)
		if (val === -1) continue
		bits += val.toString(2).padStart(5, '0')
	}
	const bytes: number[] = []
	for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2))
	return Buffer.from(bytes)
}

function totpAgora(secretBase32: string): string {
	const key = base32Decode(secretBase32)
	const contador = Math.floor(Date.now() / 1000 / 30)
	const buf = Buffer.alloc(8)
	buf.writeBigUInt64BE(BigInt(contador))
	const hmac = createHmac('sha1', key).update(buf).digest()
	const offset = hmac[hmac.length - 1] & 0xf
	const codigo =
		((hmac[offset] & 0x7f) << 24) |
		((hmac[offset + 1] & 0xff) << 16) |
		((hmac[offset + 2] & 0xff) << 8) |
		(hmac[offset + 3] & 0xff)
	return String(codigo % 1_000_000).padStart(6, '0')
}

// 1. Conta no Auth — reaproveita se já existir.
let usuarioId: string
const criar = await fetch(`${baseUrl}/auth/v1/admin/users`, {
	method: 'POST',
	headers: { ...anonHeaders, authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
	body: JSON.stringify({ email, password: senha, email_confirm: true, app_metadata: { papel } }),
})
const corpoCriar = (await criar.json().catch(() => ({}))) as { id?: string; msg?: string }
if (criar.ok && corpoCriar.id) {
	usuarioId = corpoCriar.id
} else {
	// Já existe — atualiza a senha para a que passamos, para o login funcionar de novo.
	const busca = await fetch(`${baseUrl}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, {
		headers: { ...anonHeaders, authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
	})
	const encontrados = (await busca.json()) as { users?: { id: string }[] }
	const existente = encontrados.users?.[0]
	if (!existente)
		throw new Error(`Falha ao criar e não achei ${email} para reaproveitar: ${JSON.stringify(corpoCriar)}`)
	usuarioId = existente.id
	await fetch(`${baseUrl}/auth/v1/admin/users/${usuarioId}`, {
		method: 'PUT',
		headers: { ...anonHeaders, authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
		body: JSON.stringify({ password: senha, app_metadata: { papel } }),
	})
}

// 2. Perfil em public.usuario.
const db = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } })
await db.connect()
await db.query(
	`INSERT INTO public.usuario (id, nome, email, papel) VALUES ($1, $2, $3, $4)
	 ON CONFLICT (id) DO UPDATE SET papel = EXCLUDED.papel, ativo = true`,
	[usuarioId, 'Correspondente de Teste', email, papel],
)
await db.end()

// 3. Sessão com senha, para poder chamar os endpoints de MFA como essa pessoa.
const login = await fetch(`${baseUrl}/auth/v1/token?grant_type=password`, {
	method: 'POST',
	headers: anonHeaders,
	body: JSON.stringify({ email, password: senha }),
})
const sessao = (await login.json()) as { access_token?: string; error?: string; msg?: string }
if (!sessao.access_token) throw new Error(`Falha no login: ${JSON.stringify(sessao)}`)
const userHeaders = { ...anonHeaders, authorization: `Bearer ${sessao.access_token}` }

// 4. Remove fatores TOTP de tentativas anteriores (verificados ou não) pela Admin API —
// a API de usuário recusa apagar um fator 'verified' sem sessão aal2, que é justamente o
// que ainda não temos aqui.
const usuarioAuth = (await (
	await fetch(`${baseUrl}/auth/v1/admin/users/${usuarioId}`, {
		headers: { ...anonHeaders, authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
	})
).json()) as { factors?: { id: string }[] }
for (const fator of usuarioAuth.factors ?? []) {
	await fetch(`${baseUrl}/auth/v1/admin/users/${usuarioId}/factors/${fator.id}`, {
		method: 'DELETE',
		headers: { ...anonHeaders, authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
	})
}

// 5. Enroll do fator TOTP.
const enroll = await fetch(`${baseUrl}/auth/v1/factors`, {
	method: 'POST',
	headers: userHeaders,
	body: JSON.stringify({ factor_type: 'totp' }),
})
const fator = (await enroll.json()) as { id?: string; totp?: { secret?: string }; error?: string }
if (!fator.id || !fator.totp?.secret) throw new Error(`Falha no enroll de MFA: ${JSON.stringify(fator)}`)

// 6. Challenge + verify, com o código calculado do segredo — o que o app autenticador faria.
const challenge = await fetch(`${baseUrl}/auth/v1/factors/${fator.id}/challenge`, {
	method: 'POST',
	headers: userHeaders,
})
const desafio = (await challenge.json()) as { id?: string }
if (!desafio.id) throw new Error(`Falha no challenge de MFA: ${JSON.stringify(desafio)}`)

const codigo = totpAgora(fator.totp.secret)
const verify = await fetch(`${baseUrl}/auth/v1/factors/${fator.id}/verify`, {
	method: 'POST',
	headers: userHeaders,
	body: JSON.stringify({ challenge_id: desafio.id, code: codigo }),
})
const verificado = (await verify.json()) as { access_token?: string; error?: string; msg?: string }
if (!verificado.access_token)
	throw new Error(`Falha ao verificar o código MFA: ${JSON.stringify(verificado)}`)

console.log(`Pronto: ${email} (${papel}), senha "${senha}", com 2FA já ativo.`)
console.log('Entre em http://localhost:3000/dwhub/login e digite o e-mail e a senha você mesmo.')
console.log(
	'No passo do código de 6 dígitos, este é o código válido agora (mude rápido, expira em ~30s):',
	totpAgora(fator.totp.secret),
)

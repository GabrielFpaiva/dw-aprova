/**
 * Gera um convite pendente para testar o fluxo real de convite (criar senha + QR do 2FA).
 *
 * Grava só o hash do token em `public.convite`, como o `Convite.criar` faz, e imprime o link.
 * O convite é criado em nome de um usuário que já exista (`criado_por`), por padrão o de
 * `seed-usuario-teste.ts`. Quem aceita o convite usa um e-mail NOVO, diferente do criador.
 *
 * Uso, a partir de `packages/api`:
 *   bun --env-file=../../.env scripts/gerar-convite-teste.ts
 *   bun --env-file=../../.env scripts/gerar-convite-teste.ts novo@teste.dev ADMIN_GERAL teste@teste.dev
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import pg from 'pg'

const [email = 'convidado@teste.dev', papel = 'ADMIN_GERAL', criador = 'teste@teste.dev'] =
	process.argv.slice(2)
const { DATABASE_URL } = process.env
if (!DATABASE_URL) throw new Error('Defina DATABASE_URL (rode com --env-file=../../.env)')

const token = randomBytes(32).toString('base64url')
const tokenHash = createHash('sha256').update(token).digest('hex')

const db = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } })
await db.connect()

const autor = await db.query('SELECT id FROM public.usuario WHERE email = $1', [criador])
if (!autor.rows[0])
	throw new Error(
		`Usuário criador ${criador} não existe em public.usuario. Rode seed-usuario-teste.ts antes.`,
	)

await db.query(`DELETE FROM public.convite WHERE email = $1 AND aceito_em IS NULL`, [email])
await db.query(
	`INSERT INTO public.convite (id, nome, email, papel, token_hash, expira_em, criado_por)
	 VALUES ($1, $2, $3, $4, $5, now() + interval '48 hours', $6)`,
	[randomUUID(), 'Convidado de Teste', email, papel, tokenHash, autor.rows[0].id],
)
await db.end()

console.log(`Convite criado para ${email} (${papel}), válido por 48h.`)
console.log(`http://localhost:3000/dwhub/convite/${token}?email=${encodeURIComponent(email)}&nome=Convidado`)

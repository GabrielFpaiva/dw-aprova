/**
 * Semente do e2e do app do cliente (`packages/app/e2e`, task 29, frente 3): os clientes de `app-e2e/dados.ts`, o
 * corretor do link e o imóvel publicado do explorar. **Apaga antes de semear** (`TRUNCATE ... CASCADE` nas tabelas da bateria), por isso só roda em
 * banco local (`exigirBancoLocal`) e, como a bateria da API, só com a trava do 5437: quem chama é o
 * `packages/app/e2e/rodar.ts`, que a toma antes do Playwright e a solta no fim.
 *
 * O banco é o `postgres` do 5437, o mesmo da bateria e do percurso: um banco novo não recebe as migrations (o
 * `pg_cron` só existe no banco configurado no Supabase local), então a separação entre agentes é a trava.
 *
 * Uso, de dentro de `packages/api`:
 *   DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun scripts/seed-app.ts
 */
import 'reflect-metadata'
import { CADASTRADOS, CORRETOR_DO_LINK, EMPREENDIMENTO_DO_APP, SEM_EMAIL } from './app-e2e/dados'
import { exigirBancoLocal } from './percurso/bancoLocal'

exigirBancoLocal()

const { db } = await import('@shared/db/drizzle')
const { pool } = await import('@shared/db/drizzle/client')
const { cliente, empreendimento, usuario } = await import('@shared/db/drizzle/schema')
const { Papel } = await import('@shared/auth')
const { TABELAS, semearContaDeAcesso, truncar } = await import('../tests/support/semear')

await truncar(TABELAS)

await semearContaDeAcesso(CORRETOR_DO_LINK.id)
await db.insert(usuario).values({
	id: CORRETOR_DO_LINK.id,
	nome: 'Corretor do Link',
	email: 'corretor.link@dwaprova.dev',
	papel: Papel.CORRETOR,
	codigoCorretor: CORRETOR_DO_LINK.codigo,
})

await db.insert(cliente).values([
	...Object.values(CADASTRADOS).map(c => ({
		id: c.id,
		cpf: c.cpf,
		email: c.email,
		origem: 'HUB' as const,
	})),
	{ id: SEM_EMAIL.id, cpf: SEM_EMAIL.cpf, origem: 'HUB' as const },
])

await db.insert(empreendimento).values({
	id: EMPREENDIMENTO_DO_APP.id,
	nome: EMPREENDIMENTO_DO_APP.nome,
	endereco: {
		logradouro: 'Rua das Acácias',
		numero: '120',
		bairro: EMPREENDIMENTO_DO_APP.bairro,
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58055-000',
	},
	descricao: 'Empreendimento do e2e do app.',
	caracteristicas: [...EMPREENDIMENTO_DO_APP.caracteristicas],
	galeria: [],
	publicado: true,
	valor: EMPREENDIMENTO_DO_APP.valor,
})

console.log(
	`app semeado: ${Object.keys(CADASTRADOS).length} cadastrados, 1 sem e-mail, corretor ${CORRETOR_DO_LINK.codigo}, ${EMPREENDIMENTO_DO_APP.nome}`,
)
await pool.end()

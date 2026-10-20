/**
 * Lapada 2 da auditoria (18/10): contas a mais sobre a semente do percurso, para os testes de isolamento e de
 * desvio. Roda depois do `seed-percurso.ts`, no mesmo banco local.
 * - Bruno, um segundo corretor (sem carteira);
 * - Carla, uma segunda correspondente, **indisponível**, para a sinalização da venda cair na Rita;
 * - Fernanda, do financeiro.
 */
import 'reflect-metadata'
import { exigirBancoLocal } from '../percurso/bancoLocal'

exigirBancoLocal()

const { db } = await import('@shared/db/drizzle')
const { pool } = await import('@shared/db/drizzle/client')
const { usuario } = await import('@shared/db/drizzle/schema')
const { Papel } = await import('@shared/auth')
const { semearContaDeAcesso } = await import('../../tests/support/semear')

const { EXTRAS } = await import('./contas')

for (const c of Object.values(EXTRAS)) await semearContaDeAcesso(c.id)
await db
	.insert(usuario)
	.values([
		{ ...EXTRAS.corretor2, papel: Papel.CORRETOR },
		{ ...EXTRAS.correspondente2, papel: Papel.CORRESPONDENTE, disponivel: false },
		{ ...EXTRAS.financeiro, papel: Papel.FINANCEIRO },
	])
	.onConflictDoNothing()

console.log(
	`lapada: ${Object.values(EXTRAS)
		.map(c => c.email)
		.join(', ')}`,
)
await pool.end()

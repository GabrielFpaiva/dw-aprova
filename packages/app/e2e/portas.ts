/**
 * As portas e o banco do e2e do app, por variável (I8 da revisão do plano): o implementador usa a base 3310, o revisor
 * 3320 e o agente de testes 3330 (`PROTOCOLO.md`), sem um derrubar o servidor do outro.
 */
const base = Number(process.env.APP_E2E_PORTA_BASE ?? 3310)

export const PORTAS = { app: base, api: base + 1, supabase: base + 2, leitor: base + 3 } as const

export const BANCO_DO_E2E =
	process.env.APP_E2E_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5437/postgres'

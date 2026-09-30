/**
 * As contas e os dados fixos do percurso da reunião, num lugar só: a semente
 * (`seed-percurso.ts`) grava, o Supabase de mentira (`supabase-local.ts`) deixa entrar e o E2E
 * (`packages/site/e2e/percurso-da-reuniao.spec.ts`) digita os mesmos valores — lá repetidos, porque
 * o site não importa código da API.
 */
export const SENHA_DO_PERCURSO = 'Percurso#2026'

/** Só vale contra o Supabase de mentira: o JWT que ele assina e a API local confere. */
export const SEGREDO_JWT_DO_PERCURSO = 'segredo-do-percurso-local-com-tamanho-para-hmac-sha256'

export const CORRETOR = {
	id: '5a1f0c3e-2b4d-4e6f-8a9b-0c1d2e3f4a5b',
	nome: 'Marcos Corretor',
	email: 'corretor.percurso@dwaprova.dev',
} as const

export const CORRESPONDENTE = {
	id: '6b2e1d4f-3c5a-4f7b-9c0d-1e2f3a4b5c6d',
	nome: 'Rita Correspondente',
	email: 'correspondente.percurso@dwaprova.dev',
} as const

export const GERENTE = {
	id: '7c3f2e5a-4d6b-4a8c-8d1e-2f3a4b5c6d7e',
	nome: 'Gerente do Percurso',
	email: 'gerente.percurso@dwaprova.dev',
} as const

export const EMPREENDIMENTO = 'Residencial Percurso'
export const UNIDADE = { bloco: 'A', numero: '101' } as const

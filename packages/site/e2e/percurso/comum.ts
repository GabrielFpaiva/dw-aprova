import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'

/**
 * O que os dois percursos contra a API de verdade dividem (`percurso-da-reuniao.spec.ts` e
 * `percurso-com-correcoes.spec.ts`): as contas que a semente grava, o empreendimento, os PDFs e a entrada.
 */

/** As contas de `packages/api/scripts/percurso/contas.ts`, que a semente grava. */
export const SENHA = 'Percurso#2026'
export const CORRETOR = { email: 'corretor.percurso@dwaprova.dev', nome: 'Marcos Corretor' }
export const CORRESPONDENTE = { email: 'correspondente.percurso@dwaprova.dev', nome: 'Rita Correspondente' }
export const EMPREENDIMENTO = 'Residencial Percurso'
/** Task 93: sem unidade, o imóvel do cliente é o empreendimento com a preferência de andar. */
export const ANDAR = 'Térreo'

export const pdf = (arquivo: string) => ({
	name: arquivo,
	mimeType: 'application/pdf',
	buffer: readFileSync(join(__dirname, '..', 'fixtures', arquivo)),
})

/** A primeira leva de quem declara renda formal: o que a sinalização do passo 6 exige. */
export const PRIMEIRA_LEVA = [
	'Documento de identidade (RG, CPF ou carteira de motorista)',
	'Comprovante de residência',
	'Contracheque',
	'Contracheque',
] as const

export async function entrar(page: Page, email: string): Promise<void> {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(SENHA)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

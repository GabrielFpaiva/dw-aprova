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

/** A segunda leva do cliente dos percursos, solteiro e de renda formal (task 105): a certidão e o FGTS. */
export const SEGUNDA_LEVA = ['Certidão de nascimento', 'FGTS'] as const

/**
 * O corretor, na B09 já aberta, anexa um arquivo em cada vaga dos `tipos` que ainda pede anexo. Confere o
 * modal fechado e não o aviso, que some sozinho em 5 s.
 */
export async function anexarNaB09(corretor: Page, tipos: readonly string[], prefixo: string): Promise<void> {
	for (const [i, tipo] of tipos.entries()) {
		const linha = corretor
			.locator('.dwhub-linha-documento', { hasText: tipo })
			.filter({ has: corretor.getByRole('button', { name: 'Anexar' }) })
			.first()
		await linha.getByRole('button', { name: 'Anexar' }).click()
		const modal = corretor.getByRole('dialog', { name: 'Anexar novo documento' })
		await modal
			.locator('input[type="file"]')
			.setInputFiles({ ...pdf('documento.pdf'), name: `${prefixo}-${i + 1}.pdf` })
		await modal.getByRole('button', { name: 'Anexar ao processo' }).click()
		await expect(modal).toHaveCount(0)
	}
}

/**
 * O correspondente, na C02 já aberta, abre na C03 o documento de cada um dos `tipos` (um por tipo) e aprova:
 * desde a task 105, o envio ao banco espera as duas levas aprovadas.
 */
export async function aprovarNaC03(correspondente: Page, tipos: readonly string[]): Promise<void> {
	for (const tipo of tipos) {
		await correspondente.getByRole('tab', { name: /^Documentos/ }).click()
		const doTipo = correspondente
			.getByRole('region', { name: 'Documentos' })
			.getByRole('listitem')
			.filter({ has: correspondente.getByRole('link', { name: tipo, exact: true }) })
		await doTipo.filter({ hasNotText: 'Aprovado' }).first().getByRole('link').click()
		await expect(correspondente.getByRole('heading', { level: 1, name: tipo })).toBeVisible()
		await correspondente
			.getByRole('region', { name: 'Decisão' })
			.getByRole('button', { name: 'Aprovar documento' })
			.click()
		await expect(correspondente).toHaveURL(/aba=DOCUMENTOS/)
		await expect(doTipo.filter({ hasText: 'Aprovado' })).toHaveCount(1)
	}
}

export async function entrar(page: Page, email: string): Promise<void> {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(SENHA)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

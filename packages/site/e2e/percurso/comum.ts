import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'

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
	for (const [i, tipo] of tipos.entries()) {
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
		// o tipo repetido (os dois contracheques da primeira leva) conta os aprovados até aqui
		const aprovadosDoTipo = tipos.slice(0, i + 1).filter(t => t === tipo).length
		await expect(doTipo.filter({ hasText: 'Aprovado' })).toHaveCount(aprovadosDoTipo)
	}
}

/**
 * Task 102.2: o aviso verde some sozinho em 5 s (`components/hub/AvisoFlutuante.tsx`), e a região `status` fica,
 * vazia. Conferir depois da ação perdia a janela com a máquina carregada: o 10.2 falhou 1 vez em 8 na auditoria de
 * 18/10, lendo o aviso vazio. Aqui a espera começa antes da ação e pega o aviso no instante em que ele aparece.
 * O texto é o do aviso inteiro (`exact`): "X anexado." não pode passar por "X anexado. O correspondente foi avisado.".
 *
 * O aviso anterior de mesmo texto (o segundo contracheque depois do primeiro) sai antes da ação: senão a espera
 * resolvia nele, e o passo ficava verde sem aviso nenhum da ação nova (review da task 102).
 */
export async function comAviso(page: Page, texto: string, acao: () => Promise<unknown>): Promise<void> {
	const doTexto = page.getByRole('status').getByText(texto, { exact: true })
	await expect(doTexto).toHaveCount(0, { timeout: 10_000 })
	const aviso = doTexto.first().waitFor({ state: 'visible', timeout: 20_000 })
	await acao()
	await aviso
}

/**
 * Clica num alvo da barra como uma pessoa no celular (task 102.3, da lapada de 18/10): abaixo de 900 px o menu do
 * Hub vira gaveta ("Abrir menu"), e o alvo fora de vista pede a gaveta aberta antes. No desktop, só clica.
 *
 * Espera a tela antes de decidir: o alvo à vista (desktop) ou o botão da gaveta (celular). Decidir pelo
 * `isVisible` na hora abria a gaveta que o desktop não tem, quando o link ainda não tinha renderizado.
 */
export async function pelaGaveta(page: Page, alvo: Locator): Promise<void> {
	const menu = page.getByRole('button', { name: 'Abrir menu' })
	await expect(alvo.or(menu).first()).toBeVisible()
	if (!(await alvo.first().isVisible())) await menu.click()
	await alvo.first().click()
}

export async function entrar(page: Page, email: string): Promise<void> {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(SENHA)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

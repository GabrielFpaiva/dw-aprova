import { expect, test } from '@playwright/test'
import { IDENTIDADE } from '../../api/scripts/app-e2e/dados'
import { desligarProvaDeVida, entrarComClienteNovoPeloLink, ligarProvaDeVida } from './apoio'

/**
 * A identidade (task 29, frente 4) contra a API de verdade, com a Didit de mentira (`PROVA_DE_VIDA_MOCK`): com o
 * Mock não há modal, a verificação "termina" na hora e o cenário decide. Um cliente novo por teste, pelo link.
 */
test.afterEach(desligarProvaDeVida)

const comecar = async (page: import('@playwright/test').Page) => {
	await expect(page.getByRole('heading', { name: 'Agora vamos confirmar que é você' })).toBeVisible()
	await page.getByRole('checkbox', { name: /Autorizo a DW e a Didit/ }).check()
	await page.getByRole('button', { name: 'Começar' }).click()
}

test('aprovada: o "Ver apartamentos" leva à 04A, e o aceite, a espera e a identidade confirmada', async ({
	page,
}) => {
	await ligarProvaDeVida('APROVADA')
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.aprovada)
	await expect(page).toHaveURL(/\/identidade$/)
	await comecar(page)
	await expect(page.getByRole('heading', { name: 'Identidade confirmada!' })).toBeVisible()
	await page.getByRole('button', { name: 'Continuar para pré-aprovação' }).click()
	// a guarda leva à pré-aprovação (PR F2)
	await expect(page).toHaveURL(/\/pre-aprovacao$/)
	await expect(page.getByRole('heading', { name: 'Falta pouco para a pré-aprovação' })).toBeVisible()
})

test('rosto recusado: 04H, e "Tentar de novo" volta à 04A', async ({ page }) => {
	await ligarProvaDeVida('ROSTO_RECUSADO')
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.recusada)
	await comecar(page)
	await expect(page.getByRole('heading', { name: 'Não conseguimos confirmar seu rosto' })).toBeVisible()
	await page.getByRole('button', { name: 'Tentar de novo' }).click()
	await expect(page.getByRole('heading', { name: 'Agora vamos confirmar que é você' })).toBeVisible()
})

test('recarregar na espera continua a espera até a decisão', async ({ page }) => {
	await ligarProvaDeVida('EM_ANDAMENTO')
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.recarregar)
	await comecar(page)
	await expect(page.getByRole('heading', { name: 'Estamos confirmando sua identidade' })).toBeVisible()
	await page.reload()
	await expect(page.getByRole('heading', { name: 'Estamos confirmando sua identidade' })).toBeVisible()
	await ligarProvaDeVida('APROVADA')
	await expect(page.getByRole('heading', { name: 'Identidade confirmada!' })).toBeVisible({ timeout: 20_000 })
})

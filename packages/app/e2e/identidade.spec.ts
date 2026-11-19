import { expect, test } from '@playwright/test'
import { IDENTIDADE } from '../../api/scripts/app-e2e/dados'
import {
	capturarIdentidade,
	conferidorDeMentira,
	desligarProvaDeVida,
	entrarComClienteNovoPeloLink,
	ligarProvaDeVida,
} from './apoio'

/**
 * A identidade no celular (task 29, frente 4; spec de 17/11) contra a API de verdade, com a Human de mentira
 * (`conferidorDeMentira`): a captura é a do app, a decisão é a da `similaridade` dada, e a API grava o resultado e o RG.
 * Um cliente novo por teste, pelo link.
 */
test.afterEach(desligarProvaDeVida)

test('confirmada: o "Continuar" da 06 leva à 04A, e a captura até a identidade confirmada e a pré-aprovação', async ({
	page,
}) => {
	await ligarProvaDeVida()
	await conferidorDeMentira(page, 0.9)
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.aprovada)
	await expect(page).toHaveURL(/\/identidade$/)
	await capturarIdentidade(page)
	await expect(page.getByRole('heading', { name: 'Identidade confirmada!' })).toBeVisible()
	await page.getByRole('button', { name: 'Continuar para pré-aprovação' }).click()
	// a guarda leva à pré-aprovação (PR F2)
	await expect(page).toHaveURL(/\/pre-aprovacao$/)
	await expect(page.getByRole('heading', { name: 'Falta pouco para a pré-aprovação' })).toBeVisible()
})

test('rosto que não bate: 04H, e "Tentar de novo" volta à 04A', async ({ page }) => {
	await ligarProvaDeVida()
	await conferidorDeMentira(page, 0.2)
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.recusada)
	await capturarIdentidade(page)
	await expect(page.getByRole('heading', { name: 'Não conseguimos confirmar seu rosto' })).toBeVisible()
	await page.getByRole('button', { name: 'Tentar de novo' }).click()
	await expect(page.getByRole('heading', { name: 'Agora vamos confirmar que é você' })).toBeVisible()
})

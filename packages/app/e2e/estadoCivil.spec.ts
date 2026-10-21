import { expect, type Page, test } from '@playwright/test'
import { montarApiDoEstadoCivil } from './apoio-estado-civil'

/**
 * O estado civil pela tela (task 106-D, C-D7b e C-D10): na 05B as opções de renda esperam por ele e o `PUT` vai antes
 * da renda; na 20.1 o cartão pede o que falta. A API é de mentira (`apoio-estado-civil.ts`): sem banco.
 */
const TEXTO_ANTES = 'Escolha antes o seu estado civil'
const TEXTO_409 = 'O seu estado civil já foi registrado. Se precisar mudar, fale com a DW.'

const opcaoDeRenda = (page: Page) => page.getByRole('button', { name: /Com carteira assinada/ })

async function ateA05B(page: Page) {
	await page.goto('/pre-aprovacao?passo=renda')
	await expect(page.getByRole('heading', { name: 'Como você recebe seu dinheiro?' })).toBeVisible()
}

test('na 05B sem escolha as opções de renda esperam, dizem o motivo e não pedem nada', async ({ page }) => {
	const api = await montarApiDoEstadoCivil(page, { estadoCivil: null })
	await ateA05B(page)
	await expect(page.getByText(TEXTO_ANTES)).toBeVisible()
	for (const nome of [/Com carteira assinada/, /Sem carteira assinada/, /As duas/])
		await expect(page.getByRole('button', { name: nome })).toHaveAttribute('aria-disabled', 'true')
	// o Playwright recusa o toque em `aria-disabled`; `force` faz o toque que a pessoa faria
	await opcaoDeRenda(page).click({ force: true })
	await opcaoDeRenda(page).dblclick({ force: true })
	// um pedido, se saísse, chegaria antes disto
	await page.waitForTimeout(300)
	expect(api.pedidos).toEqual([])
	await expect(page).toHaveURL(/\/pre-aprovacao\?passo=renda$/)
})

test('escolhido o estado civil, o toque na renda manda o PUT com CASADO e só depois o POST da renda', async ({
	page,
}) => {
	const api = await montarApiDoEstadoCivil(page, { estadoCivil: null })
	await ateA05B(page)
	await page.getByLabel('Seu estado civil').selectOption({ label: 'Casado(a)' })
	await expect(page.getByText(TEXTO_ANTES)).toHaveCount(0)
	await expect(opcaoDeRenda(page)).not.toHaveAttribute('aria-disabled', 'true')
	expect(api.pedidos).toEqual([])
	await opcaoDeRenda(page).click()
	await expect(page).toHaveURL(/\/pre-aprovacao\/documentos$/)
	expect(api.pedidos).toEqual(['PUT /cliente/estado-civil', 'POST /jornada/renda'])
	expect(api.corpos).toEqual([{ estadoCivil: 'CASADO' }, { tipo: 'FORMAL' }])
	expect(api.semMock).toEqual([])
})

test('o 409 do PUT mostra a mensagem do registro e a renda não é enviada', async ({ page }) => {
	const api = await montarApiDoEstadoCivil(page, { estadoCivil: null, recusaComJaDeclarado: true })
	await ateA05B(page)
	await page.getByLabel('Seu estado civil').selectOption({ label: 'Casado(a)' })
	await opcaoDeRenda(page).click()
	await expect(page.getByText(TEXTO_409)).toBeVisible()
	expect(api.pedidos).toEqual(['PUT /cliente/estado-civil'])
	await expect(page).toHaveURL(/\/pre-aprovacao\?passo=renda$/)
})

test('na 20.1 com o estado civil nulo o cartão pede, e salvar manda o PUT e a lista passa a pedir a certidão', async ({
	page,
}) => {
	const api = await montarApiDoEstadoCivil(page, { estadoCivil: null })
	await page.goto('/minha-compra/documentos')
	await expect(page.getByRole('heading', { name: 'Falta o seu estado civil' })).toBeVisible()
	// com o estado civil nulo a API não lista certidão: ela vem do estado declarado
	await expect(page.getByText('Certidão de nascimento')).toHaveCount(0)
	await expect(page.getByText('Certidão de estado civil')).toHaveCount(0)

	await page.getByRole('combobox', { name: 'Estado civil' }).selectOption({ label: 'Casado(a)' })
	await page.getByRole('button', { name: 'Salvar estado civil' }).click()
	await expect(page.getByText('Certidão de estado civil')).toBeVisible()
	await expect(page.getByRole('heading', { name: 'Falta o seu estado civil' })).toHaveCount(0)
	expect(api.pedidos).toEqual(['PUT /cliente/estado-civil'])
	expect(api.corpos).toEqual([{ estadoCivil: 'CASADO' }])
})

test('sem a chave estadoCivil na jornada a 05B não tem o campo e a 20.1 não tem o cartão', async ({
	page,
}) => {
	const api = await montarApiDoEstadoCivil(page, { estadoCivil: undefined })
	await ateA05B(page)
	await expect(page.getByLabel('Seu estado civil')).toHaveCount(0)
	await expect(page.getByText(TEXTO_ANTES)).toHaveCount(0)
	await expect(opcaoDeRenda(page)).not.toHaveAttribute('aria-disabled', 'true')

	await page.goto('/minha-compra/documentos')
	await expect(page.getByText('Certidão de nascimento')).toBeVisible()
	await expect(page.getByRole('heading', { name: 'Falta o seu estado civil' })).toHaveCount(0)
	expect(api.pedidos).toEqual([])
})

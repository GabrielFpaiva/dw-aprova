import { expect, test } from '@playwright/test'
import { CONTATO, LEAD_DA_CAPTURA } from '../../api/scripts/app-e2e/dados'
import {
	ateOCodigo,
	ateOContatoDoClienteNovo,
	codigoMandadoPara,
	digitarCodigo,
	preencherContato,
} from './apoio'

/**
 * A 05K (task 119, C-D4) contra a API de verdade: nome e WhatsApp logo depois do código, em qualquer estado da jornada.
 * Um cliente por teste (CPF e e-mail próprios em `CONTATO`).
 */

const ota = (page: import('@playwright/test').Page) =>
	page.getByRole('heading', { name: 'Ótima notícia! Você pode continuar' })
const continuar = (page: import('@playwright/test').Page) =>
	page.getByRole('button', { name: 'Continuar', exact: true })

test('cliente novo: depois do código vem a tela do contato, e preenchida ela segue para a análise', async ({
	page,
}) => {
	await ateOContatoDoClienteNovo(page, CONTATO.novo)
	await expect(page).toHaveURL(/\/contato$/)
	await preencherContato(page, { nome: 'Maria da Silva', whatsapp: '83998761234' })
	await expect(page.getByLabel('Seu WhatsApp')).toHaveValue('(83) 9 9876-1234')
	await expect(continuar(page)).not.toHaveAttribute('aria-disabled', 'true')
	await continuar(page).click()
	await expect(ota(page)).toBeVisible()
	await expect(page).not.toHaveURL(/\/contato$/)
})

test('com o nome curto ou o WhatsApp incompleto o "Continuar" fica bloqueado e nada é enviado', async ({
	page,
}) => {
	let envios = 0
	page.on('request', r => {
		if (r.method() === 'POST' && r.url().endsWith('/jornada/contato')) envios++
	})
	await ateOContatoDoClienteNovo(page, CONTATO.bloqueado)
	await expect(continuar(page)).toHaveAttribute('aria-disabled', 'true')
	await preencherContato(page, { nome: 'A', whatsapp: '83998761234' })
	await expect(continuar(page)).toHaveAttribute('aria-disabled', 'true')
	await preencherContato(page, { nome: 'Ana', whatsapp: '8399876' })
	await expect(continuar(page)).toHaveAttribute('aria-disabled', 'true')
	// o toque num botão `aria-disabled` o Playwright não faz sem `force`: é o toque de quem não vê que está bloqueado
	await continuar(page).click({ force: true })
	await expect(page.getByRole('heading', { name: 'Seus dados de contato' })).toBeVisible()
	expect(envios).toBe(0)
	await preencherContato(page, { nome: 'Ana', whatsapp: '83998761234' })
	await expect(continuar(page)).not.toHaveAttribute('aria-disabled', 'true')
})

test('recarregar na tela do contato continua nela, com a sessão', async ({ page }) => {
	await ateOContatoDoClienteNovo(page, CONTATO.recarregar)
	await page.reload()
	await expect(page).toHaveURL(/\/contato$/)
	await expect(page.getByRole('heading', { name: 'Seus dados de contato' })).toBeVisible()
	await expect(page.getByLabel('Seu nome')).toHaveValue('')
})

test('dois toques no "Continuar" no mesmo instante mandam um pedido só', async ({ page }) => {
	let envios = 0
	page.on('request', r => {
		if (r.method() === 'POST' && r.url().endsWith('/jornada/contato')) envios++
	})
	await ateOContatoDoClienteNovo(page, CONTATO.duploToque)
	await preencherContato(page)
	await continuar(page).evaluate(b => {
		;(b as HTMLButtonElement).click()
		;(b as HTMLButtonElement).click()
	})
	await expect(ota(page)).toBeVisible()
	expect(envios).toBe(1)
})

test('erro da API mostra a mensagem, mantém o que foi digitado, e o segundo toque grava', async ({
	page,
}) => {
	await ateOContatoDoClienteNovo(page, CONTATO.erro)
	await preencherContato(page, { nome: 'Maria da Silva', whatsapp: '83998761234' })
	await page.route('**/jornada/contato', rota =>
		rota.fulfill({ status: 500, json: { error: 'ERRO_INESPERADO' } }),
	)
	await continuar(page).click()
	await expect(page.getByRole('alert')).toHaveText('Não foi possível agora. Tente de novo.')
	await expect(page).toHaveURL(/\/contato$/)
	await expect(page.getByLabel('Seu nome')).toHaveValue('Maria da Silva')
	await expect(page.getByLabel('Seu WhatsApp')).toHaveValue('(83) 9 9876-1234')
	await page.unroute('**/jornada/contato')
	await continuar(page).click()
	await expect(ota(page)).toBeVisible()
})

test('o WhatsApp de um lead da captura não é recusado: o cliente segue para a análise', async ({ page }) => {
	await ateOContatoDoClienteNovo(page, CONTATO.lead)
	await preencherContato(page, { nome: 'Outra Pessoa', whatsapp: LEAD_DA_CAPTURA.telefone })
	await continuar(page).click()
	await expect(ota(page)).toBeVisible()
	await expect(page.getByRole('alert')).toHaveCount(0)
})

test('cliente em análise sem nome nem WhatsApp abre o app e cai no contato, e depois vai aos imóveis', async ({
	page,
}) => {
	const { cpf, email } = CONTATO.emAnalise
	const marcador = await ateOCodigo(page, cpf, email)
	await digitarCodigo(page, await codigoMandadoPara(email, marcador))
	await expect(page.getByRole('heading', { name: 'Seus dados de contato' })).toBeVisible()
	await expect(page).toHaveURL(/\/contato$/)
	await preencherContato(page)
	await continuar(page).click()
	await expect(page).toHaveURL(/\/explorar$/)
	await expect(page.getByRole('button', { name: 'Aviso sobre a sua pré-aprovação' })).toBeVisible()
})

test('"Sair" sai da 05K: volta à abertura e a sessão não volta sozinha', async ({ page }) => {
	await ateOContatoDoClienteNovo(page, CONTATO.sair)
	await page.getByRole('button', { name: 'Sair' }).click()
	await page.waitForURL(u => u.pathname === '/abertura')
	await page.goto('/')
	await expect(page).toHaveURL(/\/abertura$/)
	await expect(page.getByRole('heading', { name: 'Seus dados de contato' })).toHaveCount(0)
})

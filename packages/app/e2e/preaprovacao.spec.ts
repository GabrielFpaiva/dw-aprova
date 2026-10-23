import { expect, type Page, test } from '@playwright/test'
import { PRE_APROVACAO } from '../../api/scripts/app-e2e/dados'
import {
	desligarProvaDeVida,
	entrarComClienteNovoPeloLink,
	idDoCliente,
	ligarProvaDeVida,
	PDF_DE_TESTE,
	revisarPeloHub,
} from './apoio'

/**
 * A pré-aprovação (task 29, frente 4, PR F2) contra a API de verdade, com a Didit de mentira: do CPF à conta criada,
 * com o corretor revisando pelas rotas do Hub. Um cliente novo por teste, pelo link.
 */
test.afterEach(desligarProvaDeVida)

/** Envia um PDF pelo seletor escondido da tela (o toque no cartão só abre a escolha do arquivo). */
async function enviarPdf(page: Page, aceita = 'image/*,application/pdf') {
	await page.locator(`input[type="file"][accept="${aceita}"]`).setInputFiles(PDF_DE_TESTE)
}

async function ateMandarParaAnalise(page: Page) {
	await expect(page.getByRole('heading', { name: 'Agora vamos confirmar que é você' })).toBeVisible()
	await page.getByRole('checkbox', { name: /Autorizo a DW e a Didit/ }).check()
	await page.getByRole('button', { name: 'Começar' }).click()
	await page.getByRole('button', { name: 'Continuar para pré-aprovação' }).click()
	await expect(page.getByRole('heading', { name: 'Falta pouco para a pré-aprovação' })).toBeVisible()
	await page.getByRole('button', { name: 'Começar a enviar' }).click()
	// task 106-D: as opções de renda esperam pelo estado civil (aria-disabled), e o toque na renda manda o PUT antes
	await expect(page.getByRole('button', { name: /Com carteira assinada/ })).toHaveAttribute(
		'aria-disabled',
		'true',
	)
	await page.getByLabel('Seu estado civil').selectOption({ label: 'Casado(a)' })
	await expect(page.getByRole('button', { name: /Com carteira assinada/ })).not.toHaveAttribute(
		'aria-disabled',
		'true',
	)
	await page.getByRole('button', { name: /Com carteira assinada/ }).click()
	await expect(page.getByRole('heading', { name: 'Seus dois últimos contracheques' })).toBeVisible()
	await enviarPdf(page)
	await expect(page.getByText('2 de 4 enviados')).toBeVisible()
	await enviarPdf(page)
	await expect(page.getByText('3 de 4 enviados')).toBeVisible()
	await page.getByRole('button', { name: 'Continuar' }).click()
	await expect(page.getByRole('heading', { name: 'Comprovante de residência' })).toBeVisible()
	await enviarPdf(page, 'application/pdf')
	await expect(page.getByRole('heading', { name: 'Tudo pronto' })).toBeVisible()
	await page.getByRole('button', { name: 'Mandar para a análise' }).click()
	await expect(
		page.getByRole('heading', { name: 'Estamos analisando seus documentos com segurança' }),
	).toBeVisible()
}

test('do CPF à conta criada, com a pré-aprovação revisada pelo Hub', async ({ page }) => {
	await ligarProvaDeVida('APROVADA')
	await entrarComClienteNovoPeloLink(page, PRE_APROVACAO.conta)
	await ateMandarParaAnalise(page)
	await page.getByRole('button', { name: 'Ver os imóveis' }).click()
	await page.getByRole('button', { name: 'Aviso sobre a sua pré-aprovação' }).click()
	await expect(
		page.getByText('Estamos analisando seus documentos. A gente avisa por e-mail quando sair.'),
	).toBeVisible()

	await revisarPeloHub(await idDoCliente(PRE_APROVACAO.conta.cpf))
	await page.goto('/')
	await expect(page.getByRole('heading', { name: 'Pré-aprovação concluída!' })).toBeVisible()
	await page.getByRole('button', { name: 'Criar meu acesso' }).click()
	await page.getByLabel('Seu nome').fill('Maria da Silva')
	await page.getByLabel('Seu WhatsApp').fill('83998761234')
	await expect(page.getByLabel('Seu WhatsApp')).toHaveValue('(83) 9 9876-1234')
	await page.getByRole('button', { name: 'Criar meu acesso' }).click()
	await expect(page).toHaveURL(/\/explorar$/)
	await expect(page.getByText(/Estamos analisando/)).toHaveCount(0)
})

test('um contracheque devolvido volta pela 05I e é reenviado', async ({ page }) => {
	await ligarProvaDeVida('APROVADA')
	await entrarComClienteNovoPeloLink(page, PRE_APROVACAO.devolvido)
	await ateMandarParaAnalise(page)
	await revisarPeloHub(await idDoCliente(PRE_APROVACAO.devolvido.cpf), { devolver: 'CONTRACHEQUE' })
	await page.goto('/')
	await expect(page.getByRole('heading', { name: 'Um documento precisa ser reenviado' })).toBeVisible()
	await expect(page.getByText('Cortado na foto')).toBeVisible()
	await page.getByRole('button', { name: 'Reenviar' }).click()
	await expect(page.getByRole('heading', { name: 'Seus dois últimos contracheques' })).toBeVisible()
	await enviarPdf(page)
	await expect(page.getByText('4 de 4 enviados')).toBeVisible()
	await page.getByRole('button', { name: 'Continuar' }).click()
	await page.getByRole('button', { name: 'Mandar para a análise' }).click()
	await expect(
		page.getByRole('heading', { name: 'Estamos analisando seus documentos com segurança' }),
	).toBeVisible()
})

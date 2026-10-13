import { expect, type Page, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Voltar a uma tela do Hub já lida mostra o que estava em cache no primeiro quadro, sem o carregando: a
 * leitura fica em cache por `VALIDADE_DA_LEITURA_MS` (`lib/hub/api.ts`). A navegação é pela navbar, que troca
 * de rota no client — `page.goto` recarrega a página e leva o cache junto, como o "Sair".
 *
 * A lista de clientes é leitura viva e, desde 06/10 (`23ffd1a4`, "reread the leads and clients lists on open"),
 * relê por trás ao abrir: o cliente que outra pessoa cadastrou aparece sem F5. A volta faz uma leitura a mais,
 * mas a tela não espera por ela (task 100: o teste ainda afirmava a regra de antes).
 */

const CLIENTES = {
	contagem: { TODOS: 1, EM_NEGOCIACAO: 0, FINANCIAMENTO: 0, CONTRATO_ASSINADO: 0, SEM_NEGOCIACAO: 1 },
	clientes: [
		{
			id: '33333333-3333-4333-8333-333333333333',
			nome: 'Bruno Sales',
			cpf: '123.456.789-00',
			unidade: null,
			corretor: 'Ana Lima',
			correspondente: null,
			atualizadoEm: new Date().toISOString(),
			etapa: 'SEM_NEGOCIACAO',
		},
	],
}

function contar(page: Page, caminho: RegExp, corpo: unknown): { total: number } {
	const contagem = { total: 0 }
	page.route(caminho, route => {
		if (route.request().method() === 'GET') contagem.total++
		return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) })
	})
	return contagem
}

test('voltar a Clientes pela navbar usa o que já foi lido', async ({ page }) => {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const perfil = contar(page, /\/equipe\/me$/, { id: 'e2e', nome: 'Ana Lima', papel: 'GERENTE' })
	await page.route(/\/hub\/dono\/visao-geral/, route => route.fulfill({ status: 500, body: '' }))
	const clientes = contar(page, /\/hub\/admin\/clientes(\?.*)?$/, CLIENTES)
	// Imóveis é só a tela de passagem: a leitura dela falha e a tela mostra o erro
	await page.route(/\/hub\/admin\/imoveis$/, route => route.fulfill({ status: 500, body: '' }))

	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)

	const navbar = page.getByRole('navigation')
	await navbar.getByRole('link', { name: 'Clientes' }).click()
	await expect(page.getByText('Bruno Sales')).toBeVisible()
	expect(clientes.total).toBe(1)

	await navbar.getByRole('link', { name: 'Imóveis' }).click()
	await expect(page).toHaveURL(/\/dwhub\/imoveis$/)

	await navbar.getByRole('link', { name: 'Clientes' }).click()
	// o dado já está na tela no primeiro quadro, sem esqueleto de carregando
	await expect(page.getByText('Bruno Sales')).toBeVisible({ timeout: 500 })
	// a releitura da leitura viva vai por trás, uma vez só; o perfil continua o do cache
	await expect.poll(() => clientes.total).toBe(2)
	expect(perfil.total).toBe(1)
})

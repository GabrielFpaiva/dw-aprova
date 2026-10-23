import { expect, type Page, test } from '@playwright/test'
import { CADASTRADOS, EMPREENDIMENTO_DO_APP } from '../../api/scripts/app-e2e/dados'
import { ateOCodigo, codigoMandadoPara, digitarCodigo } from './apoio'

const IMOVEL = new RegExp(EMPREENDIMENTO_DO_APP.nome)

/** Do CPF ao explorar: o código, a 05 (que chama o crédito de verdade), a 06 e o "Ver apartamentos". */
async function ateOExplorar(page: Page, cliente: { cpf: string; email: string }) {
	const marcador = await ateOCodigo(page, cliente.cpf, cliente.email)
	await digitarCodigo(page, await codigoMandadoPara(cliente.email, marcador))
	await expect(
		page.getByRole('heading', { name: 'Só um instante, estamos preparando tudo para você' }),
	).toBeVisible()
	await expect(page.getByRole('heading', { name: 'Ótima notícia! Você pode continuar' })).toBeVisible()
	await page.getByRole('button', { name: 'Ver apartamentos' }).click()
	await expect(page).toHaveURL(/\/explorar$/)
}

async function enviarInteresse(page: Page, andar: string) {
	await page.getByRole('link', { name: IMOVEL }).click()
	await page.getByRole('button', { name: 'Tenho interesse' }).click()
	await page.getByRole('radio', { name: andar }).check()
	await page.getByRole('button', { name: 'Enviar interesse' }).click()
	await expect(page.getByRole('heading', { name: 'Interesse enviado' })).toBeVisible()
}

test('do código ao interesse registrado', async ({ page }) => {
	await ateOExplorar(page, CADASTRADOS.interesse)
	// a jornada parou na identidade (frente 4): o explorar mostra a faixa da decisão 3
	await page.getByRole('button', { name: 'Aviso sobre a sua pré-aprovação' }).click()
	await expect(page.getByText(/Em breve você confirma sua identidade/)).toBeVisible()
	await expect(page.getByText('1 imóvel')).toBeVisible()

	await page.getByRole('link', { name: IMOVEL }).click()
	// o "A partir de" é o valor do empreendimento (I2)
	await expect(page.getByText('R$ 189.000')).toBeVisible()
	await expect(page.getByText('Varanda · Elevador · Piscina')).toBeVisible()
	await page.getByRole('button', { name: 'Voltar' }).click()
	await expect(page).toHaveURL(/\/explorar$/)

	await enviarInteresse(page, 'Térreo')
	await expect(page.getByText('A equipe da DW vai entrar em contato com você.')).toBeVisible()

	// registrado na API: o segundo envio volta 409, e o app conta como enviado
	await page.getByRole('button', { name: 'Voltar aos imóveis' }).click()
	await expect(page).toHaveURL(/\/explorar$/)
	await enviarInteresse(page, 'Último andar')
	await expect(page.getByText(/Você já mandou interesse neste imóvel/)).toBeVisible()
})

test('o Voltar do app desfaz: o Voltar do aparelho não reabre o imóvel, o diálogo, a análise nem o imóvel que falhou', async ({
	page,
}) => {
	await ateOExplorar(page, CADASTRADOS.voltar)
	// a 05 saiu do histórico: o Voltar do aparelho não volta a ela (nem chama o crédito de novo)
	let creditos = 0
	page.on('request', r => {
		if (r.method() === 'POST' && r.url().endsWith('/jornada/credito')) creditos++
	})

	// explorar → detalhe → Voltar do app → Voltar do aparelho: sai do explorar, e não para o detalhe
	await page.getByRole('link', { name: IMOVEL }).click()
	await expect(page).toHaveURL(/\/imoveis\/[^/]+$/)
	await page.getByRole('button', { name: 'Voltar' }).click()
	await expect(page).toHaveURL(/\/explorar$/)

	// explorar → detalhe → 17 → "Agora não" → Voltar do aparelho: o explorar, e não o diálogo
	await page.getByRole('link', { name: IMOVEL }).click()
	await page.getByRole('button', { name: 'Tenho interesse' }).click()
	await expect(page).toHaveURL(/\/interesse$/)
	await page.getByRole('button', { name: 'Agora não' }).click()
	await expect(page).toHaveURL(/\/imoveis\/[^/]+$/)
	await page.goBack()
	await expect(page).toHaveURL(/\/explorar$/)

	await page.goBack()
	await expect(page).not.toHaveURL(/\/imoveis\/|\/interesse|\/analisando/)
	expect(creditos).toBe(0)

	// imóvel que não existe, aberto por link: "Ver outros imóveis" toma o lugar dele no histórico
	await page.goto('/imoveis/00000000-0000-4000-8000-000000000000')
	await expect(page.getByText('Este imóvel não está mais disponível.')).toBeVisible()
	await page.getByRole('button', { name: 'Ver outros imóveis' }).click()
	await expect(page).toHaveURL(/\/explorar$/)
	await page.goBack()
	await expect(page).not.toHaveURL(/\/imoveis\//)
})

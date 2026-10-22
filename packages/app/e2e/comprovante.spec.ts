import { expect, type Page, test } from '@playwright/test'
import { PDF_DE_TESTE } from './apoio'
import { FOTO_DE_TESTE, montarApiDaComprovante } from './apoio-comprovante'

/**
 * A 05E (comprovante de residência, task 106-B): foto e arquivo seguem enviando, e com um envio no ar as duas opções
 * mostram "Enviando…" e não aceitam outro toque. A API é de mentira (`apoio-comprovante.ts`): sem banco.
 */
async function ateA05E(page: Page) {
	await page.goto('/')
	await expect(page.getByRole('heading', { name: 'Comprovante de residência' })).toBeVisible()
	await expect(page.getByText('3 de 4 enviados')).toBeVisible()
}

const opcaoFoto = (page: Page) => page.getByRole('button', { name: /Enviar foto/ })
const opcaoArquivo = (page: Page) => page.getByRole('button', { name: /Enviar arquivo/ })

test('a foto do comprovante é enviada como JPEG e a tela segue para o resumo', async ({ page }) => {
	const api = await montarApiDaComprovante(page)
	await ateA05E(page)
	await page.locator('input[type="file"][accept="image/*"]').setInputFiles(FOTO_DE_TESTE)
	await expect(page.getByRole('heading', { name: 'Tudo pronto' })).toBeVisible()
	expect(api.iniciados).toEqual([{ tipo: 'COMPROVANTE_RESIDENCIA', contentType: 'image/jpeg' }])
	// o que sobe para o storage é a foto já reduzida: JPEG de verdade (FF D8 FF), não o PNG de entrada
	expect(api.subidos).toHaveLength(1)
	expect(api.subidos[0]?.contentType).toBe('image/jpeg')
	expect(api.subidos[0]?.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff')
})

test('o PDF do comprovante é enviado como veio e a tela segue para o resumo', async ({ page }) => {
	const api = await montarApiDaComprovante(page)
	await ateA05E(page)
	await page.locator('input[type="file"][accept="application/pdf"]').setInputFiles(PDF_DE_TESTE)
	await expect(page.getByRole('heading', { name: 'Tudo pronto' })).toBeVisible()
	expect(api.iniciados).toEqual([{ tipo: 'COMPROVANTE_RESIDENCIA', contentType: 'application/pdf' }])
	// "como veio": os bytes que sobem são os do arquivo escolhido, sem reencode
	expect(api.subidos).toHaveLength(1)
	expect(api.subidos[0]?.contentType).toBe('application/pdf')
	expect(api.subidos[0]?.bytes.equals(PDF_DE_TESTE.buffer)).toBe(true)
})

test('enviando, as duas opções mostram "Enviando…" e o outro toque não abre a escolha nem envia de novo', async ({
	page,
}) => {
	const api = await montarApiDaComprovante(page)
	await ateA05E(page)
	await expect(opcaoFoto(page)).not.toHaveAttribute('aria-busy', 'true')
	await expect(page.getByText('Enviando…')).toHaveCount(0)

	api.segurar()
	await page.locator('input[type="file"][accept="application/pdf"]').setInputFiles(PDF_DE_TESTE)
	await expect(opcaoFoto(page)).toHaveAttribute('aria-busy', 'true')
	await expect(opcaoArquivo(page)).toHaveAttribute('aria-busy', 'true')
	await expect(page.getByText('Enviando…')).toHaveCount(2)

	let escolhas = 0
	page.on('filechooser', () => escolhas++)
	await opcaoFoto(page).click()
	await opcaoArquivo(page).click()
	await opcaoFoto(page).dblclick()
	// a escolha de arquivo, se abrisse, chegaria antes disto
	await page.waitForTimeout(300)
	expect(escolhas).toBe(0)
	expect(api.iniciados).toHaveLength(1)

	api.soltar()
	await expect(page.getByRole('heading', { name: 'Tudo pronto' })).toBeVisible()
	expect(api.iniciados).toHaveLength(1)
})

test('a recusa da API vira mensagem e as duas opções voltam a aceitar toque', async ({ page }) => {
	const api = await montarApiDaComprovante(page)
	await ateA05E(page)
	api.falharProximoCom('ARQUIVO_DO_DOCUMENTO_INVALIDO')
	await page.locator('input[type="file"][accept="application/pdf"]').setInputFiles(PDF_DE_TESTE)
	await expect(page.getByText('Envie uma foto ou um PDF.')).toBeVisible()
	await expect(opcaoFoto(page)).not.toHaveAttribute('aria-busy', 'true')
	await expect(opcaoArquivo(page)).not.toHaveAttribute('aria-busy', 'true')
	await expect(page.getByText('Enviando…')).toHaveCount(0)

	const escolhaDoArquivo = page.waitForEvent('filechooser')
	await opcaoArquivo(page).click()
	await escolhaDoArquivo
	const escolhaDaFoto = page.waitForEvent('filechooser')
	await opcaoFoto(page).click()
	await escolhaDaFoto
})

import { expect, type Page, test } from '@playwright/test'
import { COMPRA } from '../../api/scripts/app-e2e/dados'
import { FRASES_DA_SAUDACAO } from '../src/lib/saudacao'
import { ateOCodigo, codigoMandadoPara, digitarCodigo } from './apoio'

/**
 * A saudação do Explorar (task 114) no navegador, às 9 h de João Pessoa: a frase é da manhã. O nome vem do cadastro
 * (`GET /cliente`); quem não tem nome ganha só o "Olá!". O título do leitor de tela é a frase inteira desde o começo.
 */
test.use({ timezoneId: 'America/Recife' })

/**
 * `semNome` simula o `GET /cliente` sem nome: desde a task 119 a API manda quem não tem nome à 05K, então o seed dá
 * nome a todos e o "Olá!" sem nome (a leitura que volta vazia) só se alcança pela rota. O `GET /jornada` segue real.
 */
async function entrar(page: Page, cliente: { cpf: string; email: string }, { semNome = false } = {}) {
	await page.clock.install({ time: new Date('2026-10-22T09:00:00-03:00') })
	const marcador = await ateOCodigo(page, cliente.cpf, cliente.email)
	await digitarCodigo(page, await codigoMandadoPara(cliente.email, marcador))
	await page.waitForURL(u => !u.pathname.endsWith('/codigo'))
	if (semNome)
		await page.route(
			u => u.pathname === '/cliente',
			async rota => {
				const resposta = await rota.fetch()
				await rota.fulfill({ response: resposta, json: { ...(await resposta.json()), nome: null } })
			},
		)
	await page.goto('/explorar')
}

const titulo = (page: Page) => page.getByRole('heading', { level: 1 })
const cursor = (page: Page) => page.locator('.cursor-da-saudacao')
const naTela = (page: Page) => page.locator('h1 > [aria-hidden="true"] > .absolute')
/** A saudação inteira, como o leitor de tela a lê (`sr-only`). */
const paraOLeitor = async (page: Page) =>
	(await titulo(page).evaluate(h => h.querySelector('.sr-only')?.textContent)) ?? ''
const FRASES_DA_MANHA = new RegExp(
	`^(${FRASES_DA_SAUDACAO.manha.map(f => f.replace(/[?.!]/g, '\\$&')).join('|')})$`,
)

test('sem nome no cadastro: "Olá!" e uma frase da manhã, digitada uma vez só nesta abertura', async ({
	page,
}) => {
	await entrar(page, COMPRA.negociacao, { semNome: true })
	await expect(titulo(page)).toHaveAccessibleName(/^Olá! /)
	const frase = (await paraOLeitor(page)).replace(/^Olá! /, '')
	expect(frase).toMatch(FRASES_DA_MANHA)
	// digitando: o cursor aparece, e some depois da frase inteira
	await expect(cursor(page)).toBeVisible()
	await page.clock.runFor(6_000)
	await expect(cursor(page)).toHaveCount(0)
	await expect(naTela(page)).toHaveText(`Olá! ${frase}`)
	// voltar ao Explorar pela barra de baixo mostra a mesma frase, já inteira
	await page.getByRole('link', { name: 'Perfil' }).click()
	await expect(page).toHaveURL(/\/perfil$/)
	await page.getByRole('link', { name: 'Explorar' }).click()
	await expect(page).toHaveURL(/\/explorar$/)
	await expect(titulo(page)).toBeVisible()
	// lidas uma vez, sem esperar: redigitada, a tela começaria só com o "Olá" e o cursor
	expect(await naTela(page).textContent()).toBe(`Olá! ${frase}`)
	expect(await cursor(page).count()).toBe(0)
})

test('com nome no cadastro: só o primeiro, "Olá, Ana!"', async ({ page }) => {
	await entrar(page, COMPRA.interesse)
	await expect(titulo(page)).toHaveAccessibleName(/^Olá, Ana! /)
})

test('com o movimento reduzido, a frase já vem inteira e sem cursor', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await entrar(page, COMPRA.envio, { semNome: true })
	await expect(titulo(page)).toHaveAccessibleName(/^Olá! /)
	await expect(naTela(page)).toHaveText(await paraOLeitor(page))
	await expect(cursor(page)).toHaveCount(0)
})

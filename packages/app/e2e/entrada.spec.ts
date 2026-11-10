import { expect, test } from '@playwright/test'
import { CADASTRADOS, CORRETOR_DO_LINK, NOVOS, SEM_EMAIL } from '../../api/scripts/app-e2e/dados'
import { WHATSAPP_DA_DW } from '../src/lib/contato'
import {
	ateOCodigo,
	ateOCpf,
	codigoMandadoPara,
	corretorDoCliente,
	digitarCodigo,
	enviadosPara,
} from './apoio'

test('CPF novo: aceite, e-mail, código e a tela do contato (a análise vem depois dela)', async ({ page }) => {
	const { cpf, email } = NOVOS.email
	await ateOCpf(page)
	await page.getByLabel('CPF').fill(cpf)
	await page.getByRole('button', { name: 'Iniciar análise' }).click()
	await expect(page.getByRole('heading', { name: 'Qual é o seu e-mail?' })).toBeVisible()
	const marcador = await enviadosPara(email)
	await page.getByLabel('E-mail').fill(` ${email.toUpperCase()} `)
	await page.getByRole('button', { name: 'Continuar' }).click()
	await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible()
	await digitarCodigo(page, await codigoMandadoPara(email, marcador))
	await expect(page).toHaveURL(/\/contato$/)
})

test('CPF cadastrado, colado com pontos: o código vai ao e-mail do cadastro, mascarado, e colado com espaço vale', async ({
	page,
}) => {
	const { cpf, email } = CADASTRADOS.direto
	await ateOCpf(page)
	const marcador = await enviadosPara(email)
	await page
		.getByLabel('CPF')
		.fill(`${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`)
	await page.getByRole('button', { name: 'Iniciar análise' }).click()
	await expect(page.getByText('d***@exemplo.com')).toBeVisible()
	const codigo = await codigoMandadoPara(email, marcador)
	// colado com espaço no meio (I14): o campo não corta antes da limpeza
	await digitarCodigo(page, `${codigo.slice(0, 3)} ${codigo.slice(3)}`)
	await expect(page).toHaveURL(/\/analisando$/)
})

test('o cliente que entra pelo link do corretor nasce com o corretor do link (C1)', async ({ page }) => {
	const { cpf, email } = NOVOS.link
	await ateOCpf(page, `/?c=${CORRETOR_DO_LINK.codigo.toLowerCase()}`)
	await page.getByLabel('CPF').fill(cpf)
	await page.getByRole('button', { name: 'Iniciar análise' }).click()
	await expect(page.getByRole('heading', { name: 'Qual é o seu e-mail?' })).toBeVisible()
	const marcador = await enviadosPara(email)
	await page.getByLabel('E-mail').fill(email)
	await page.getByRole('button', { name: 'Continuar' }).click()
	await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible()
	await digitarCodigo(page, await codigoMandadoPara(email, marcador))
	await expect(page).toHaveURL(/\/contato$/)
	expect(await corretorDoCliente(cpf)).toBe(CORRETOR_DO_LINK.id)
})

test('recarregar na tela do código recomeça pela entrada, sem tela quebrada', async ({ page }) => {
	const { cpf, email } = CADASTRADOS.recarregar
	await ateOCodigo(page, cpf, email)
	await page.reload()
	await expect(page).toHaveURL(/\/(cpf|consentimento)$/)
	await expect(page.getByRole('heading')).toBeVisible()
})

test('código errado mostra quantas tentativas restam', async ({ page }) => {
	const { cpf, email } = CADASTRADOS.errado
	await ateOCodigo(page, cpf, email)
	await digitarCodigo(page, '000000')
	await expect(page.getByText('Código errado. Restam 4 tentativas.')).toBeVisible()
})

test('CPF cadastrado sem e-mail fala com a DW pelo WhatsApp geral', async ({ page }) => {
	await ateOCpf(page)
	await page.getByLabel('CPF').fill(SEM_EMAIL.cpf)
	await page.getByRole('button', { name: 'Iniciar análise' }).click()
	await expect(page.getByRole('heading', { name: 'Falta um passo com a nossa equipe' })).toBeVisible()
	await expect(page.getByRole('link', { name: 'Falar no WhatsApp' })).toHaveAttribute('href', WHATSAPP_DA_DW)
})

test('dois toques no mesmo instante no "Iniciar análise" mandam um pedido só (I6)', async ({ page }) => {
	const { cpf } = CADASTRADOS.duploToque
	await ateOCpf(page)
	await page.getByLabel('CPF').fill(cpf)
	let identificacoes = 0
	page.on('request', r => {
		if (r.method() === 'POST' && r.url().endsWith('/clientes/identificacao')) identificacoes++
	})
	await page.getByRole('button', { name: 'Iniciar análise' }).evaluate(b => {
		;(b as HTMLButtonElement).click()
		;(b as HTMLButtonElement).click()
	})
	await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible()
	expect(identificacoes).toBe(1)
})

test('sessão vencida: o 401 da leitura renova a sessão e repete, sem sair da tela (I7)', async ({ page }) => {
	const { cpf, email } = CADASTRADOS.sessao
	const marcador = await ateOCodigo(page, cpf, email)
	await digitarCodigo(page, await codigoMandadoPara(email, marcador))
	await expect(page).toHaveURL(/\/analisando$/)

	// a próxima leitura da jornada volta 401, como volta com o token curto vencido
	let negado = false
	await page.route('**/jornada', async rota => {
		if (negado) return rota.continue()
		negado = true
		await rota.fulfill({ status: 401, json: { error: 'NAO_AUTENTICADO' } })
	})
	const renovacao = page.waitForRequest(r => r.url().endsWith('/clientes/sessao/renovar'))
	// uma navegação dentro do app, sem recarregar: a guarda lê a jornada
	await page.evaluate(() => {
		history.pushState({}, '', '/')
		dispatchEvent(new PopStateEvent('popstate'))
	})
	await renovacao
	// segue para onde a jornada está (a 05 já passou o crédito: o explorar), e nunca para a abertura
	await expect(page).toHaveURL(/\/(analisando|explorar)$/)
	expect(negado).toBe(true)
})

test('recarregar com a sessão (só o refresh no cofre, sem o token curto) renova e segue', async ({
	page,
}) => {
	const { cpf, email } = CADASTRADOS.recarregarComSessao
	const marcador = await ateOCodigo(page, cpf, email)
	await digitarCodigo(page, await codigoMandadoPara(email, marcador))
	await expect(page).toHaveURL(/\/analisando$/)
	await page.goto('/')
	await expect(page).toHaveURL(/\/(analisando|explorar)$/)
})

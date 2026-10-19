import { expect, type Page } from '@playwright/test'
import { PORTAS } from './portas'

const LEITOR = `http://127.0.0.1:${PORTAS.leitor}`

/** Quantos e-mails já foram para o endereço: o marcador antes de pedir um código (I1). */
export async function enviadosPara(email: string): Promise<number> {
	const r = await fetch(`${LEITOR}/codigo?para=${encodeURIComponent(email)}`)
	return ((await r.json()) as { total: number }).total
}

/** O código do primeiro e-mail mandado depois do marcador. Nunca o de um envio anterior. */
export async function codigoMandadoPara(email: string, depois: number): Promise<string> {
	let codigo: string | null = null
	await expect
		.poll(async () => {
			const r = await fetch(`${LEITOR}/codigo?para=${encodeURIComponent(email)}&depois=${depois}`)
			codigo = ((await r.json()) as { codigo: string | null }).codigo
			return codigo
		})
		.not.toBeNull()
	return codigo as unknown as string
}

export async function corretorDoCliente(cpf: string): Promise<string | null> {
	const r = await fetch(`${LEITOR}/corretor-do-cliente?cpf=${cpf}`)
	return ((await r.json()) as { corretorId: string | null }).corretorId
}

/** Abertura → 03 (marca a caixa e autoriza) → 04, com o CPF digitado. Não toca no "Iniciar análise". */
export async function ateOCpf(page: Page, caminho = '/abertura') {
	await page.goto(caminho)
	await page.getByRole('button', { name: 'Encontrar meu imóvel' }).click()
	await page.getByRole('checkbox', { name: /Autorizo/ }).check()
	await page.getByRole('button', { name: 'Autorizar e continuar' }).click()
	await expect(page.getByRole('heading', { name: 'Vamos começar pelo seu CPF' })).toBeVisible()
}

/** Do começo até a tela do código, pelo CPF dado; devolve o marcador de e-mails do destino. */
export async function ateOCodigo(page: Page, cpf: string, email: string): Promise<number> {
	await ateOCpf(page)
	const marcador = await enviadosPara(email)
	await page.getByLabel('CPF').fill(cpf)
	await page.getByRole('button', { name: 'Iniciar análise' }).click()
	await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible()
	return marcador
}

export async function digitarCodigo(page: Page, codigo: string) {
	await page.getByLabel(/código/i).fill(codigo)
	await page.getByRole('button', { name: 'Entrar' }).click()
}

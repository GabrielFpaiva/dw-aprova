import { expect, type Page } from '@playwright/test'
import { CORRETOR_DO_LINK } from '../../api/scripts/app-e2e/dados'
import { SENHA_DO_PERCURSO } from '../../api/scripts/percurso/contas'
import { PORTAS } from './portas'

const LEITOR = `http://127.0.0.1:${PORTAS.leitor}`
const API = `http://localhost:${PORTAS.api}`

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

/** Abertura → 03 (autoriza) → 04, com o CPF digitado. Não toca no "Iniciar análise". */
export async function ateOCpf(page: Page, caminho = '/abertura') {
	await page.goto(caminho)
	await page.getByRole('button', { name: 'Encontrar meu imóvel' }).click()
	await page.getByRole('button', { name: 'Continuar', exact: true }).click()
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

/** Liga a Didit de mentira da API, com o cenário da próxima decisão (frente 4). */
export async function ligarProvaDeVida(cenario = 'APROVADA') {
	await fetch(`${LEITOR}/prova-de-vida?configurado=true&cenario=${cenario}`, { method: 'POST' })
}

export async function desligarProvaDeVida() {
	await fetch(`${LEITOR}/prova-de-vida?configurado=false&cenario=APROVADA`, { method: 'POST' })
}

/** O nome e o WhatsApp da 05K (task 119): o botão só libera com os dois válidos. */
export async function preencherContato(
	page: Page,
	{ nome = 'Maria da Silva', whatsapp = '83998761234' }: { nome?: string; whatsapp?: string } = {},
) {
	await page.getByLabel('Seu nome').fill(nome)
	await page.getByLabel('Seu WhatsApp').fill(whatsapp)
}

/** Cliente novo pelo link do corretor (o código `APPE2E`), da abertura até a 05K (os dados de contato), sem preencher. */
export async function ateOContatoDoClienteNovo(page: Page, { cpf, email }: { cpf: string; email: string }) {
	await ateOCpf(page, `/abertura?c=${CORRETOR_DO_LINK.codigo}`)
	await page.getByLabel('CPF').fill(cpf)
	await page.getByRole('button', { name: 'Iniciar análise' }).click()
	await expect(page.getByRole('heading', { name: 'Qual é o seu e-mail?' })).toBeVisible()
	const marcador = await enviadosPara(email)
	await page.getByLabel('E-mail').fill(email)
	await page.getByRole('button', { name: 'Continuar' }).click()
	await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible()
	await digitarCodigo(page, await codigoMandadoPara(email, marcador))
	await expect(page.getByRole('heading', { name: 'Seus dados de contato' })).toBeVisible()
}

/**
 * Cliente novo pelo link do corretor, da abertura até o "Continuar" da 06: o código, a 05K preenchida (task 119: o
 * contato vem logo depois do código, antes da análise) e a 06. Quem segue daí é o teste.
 */
export async function entrarComClienteNovoPeloLink(
	page: Page,
	{ cpf, email, nome, whatsapp }: { cpf: string; email: string; nome?: string; whatsapp?: string },
) {
	await ateOContatoDoClienteNovo(page, { cpf, email })
	await preencherContato(page, { nome, whatsapp })
	await page.getByRole('button', { name: 'Continuar' }).click()
	await expect(page.getByRole('heading', { name: 'Ótima notícia! Você pode continuar' })).toBeVisible()
	await page.getByRole('button', { name: 'Continuar' }).click()
}

/** O id do cliente que nasceu pelo app (o leitor do `api-percurso`): o Hub revisa por ele. */
export async function idDoCliente(cpf: string): Promise<string> {
	const r = await fetch(`${LEITOR}/cliente?cpf=${cpf}`)
	const { id } = (await r.json()) as { id: string | null }
	if (!id) throw new Error(`o cliente ${cpf} não nasceu`)
	return id
}

/** O corretor do link entra pelo Supabase de mentira do `api-percurso`, com a senha do percurso. */
async function tokenDoCorretorDoLink(): Promise<string> {
	const r = await fetch(`http://localhost:${PORTAS.supabase}/auth/v1/token?grant_type=password`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email: 'corretor.link@dwaprova.dev', password: SENHA_DO_PERCURSO }),
	})
	if (!r.ok) throw new Error(`login do corretor do link: ${r.status}`)
	return ((await r.json()) as { access_token: string }).access_token
}

/**
 * O corretor revisa a pré-aprovação pelas rotas do Hub (PR C), como a ficha do cliente fará (PR G): confere cada
 * documento da leva e, com `devolver`, devolve o primeiro desse tipo. A última revisão decide a pré-aprovação.
 */
export async function revisarPeloHub(clienteId: string, { devolver }: { devolver?: string } = {}) {
	const autorizado = {
		authorization: `Bearer ${await tokenDoCorretorDoLink()}`,
		'content-type': 'application/json',
	}
	const r = await fetch(`${API}/pre-aprovacoes/${clienteId}`, { headers: autorizado })
	if (!r.ok) throw new Error(`detalhe da pré-aprovação: ${r.status} ${await r.text()}`)
	const detalhe = (await r.json()) as {
		documentos: { id: string; tipo: string; situacao: string; conferidoPeloCorretorEm: string | null }[]
	}
	const aRevisar = detalhe.documentos.filter(
		d => d.situacao === 'AGUARDANDO_REVISAO' && d.conferidoPeloCorretorEm === null,
	)
	// a API decide quando nada mais espera a conferência (`avaliarPreAprovacao`): a ordem não importa
	const devolvido = aRevisar.find(d => d.tipo === devolver)
	for (const d of aRevisar) {
		const devolve = d === devolvido
		const resposta = await fetch(
			`${API}/pre-aprovacoes/documentos/${d.id}/${devolve ? 'devolucao' : 'conferencia'}`,
			{
				method: 'POST',
				headers: autorizado,
				body: JSON.stringify(devolve ? { motivo: 'Cortado na foto' } : {}),
			},
		)
		if (!resposta.ok) throw new Error(`revisão de ${d.tipo}: ${resposta.status} ${await resposta.text()}`)
	}
}

/** Um PDF mínimo: a API confere o tamanho e o tipo do que subiu. */
export const PDF_DE_TESTE = {
	name: 'documento.pdf',
	mimeType: 'application/pdf',
	buffer: Buffer.from('%PDF-1.4\n%e2e\n'),
}

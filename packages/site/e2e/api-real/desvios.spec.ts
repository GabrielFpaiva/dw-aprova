import { type Browser, expect, type Page, request, test } from '@playwright/test'
import {
	aprovarNaC03,
	CORRESPONDENTE,
	CORRETOR,
	EMPREENDIMENTO,
	PRIMEIRA_LEVA,
	pdf,
	SENHA,
} from '../percurso/comum'

/**
 * Desvios da venda (task 102.3; nasceram na lapada 2 da auditoria, 18/10). Os caminhos fora da venda feliz, contra a API de verdade, depois dos dois percursos
 * (a Ana Paula Percurso entregue; o Bruno Correção em conformidade). Um teste por cenário, independentes entre si
 * (a falha de um não esconde os outros). Contas: as do percurso + `seed-lapada.ts` (Bruno Segundo, corretor sem
 * carteira; Carla Segunda, correspondente indisponível).
 */

const API = 'http://localhost:3401'
const GERENTE = 'gerente.percurso@dwaprova.dev'
const BRUNO = { email: 'bruno.lapada@dwaprova.dev', nome: 'Bruno Segundo' }
const CARLA = { email: 'carla.lapada@dwaprova.dev', nome: 'Carla Segunda' }

async function entrar(browser: Browser, email: string, senha = SENHA): Promise<Page> {
	const page = await (
		await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
	).newPage()
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(senha)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await page.waitForURL(u => !u.pathname.startsWith('/dwhub/login'), { timeout: 30_000 })
	return page
}

async function token(page: Page): Promise<string> {
	return page.evaluate(() => {
		for (let i = 0; i < localStorage.length; i++) {
			const chave = localStorage.key(i) ?? ''
			if (chave.endsWith('-auth-token'))
				return JSON.parse(localStorage.getItem(chave) ?? '{}').access_token ?? ''
		}
		return ''
	})
}

async function lerApi(page: Page, caminho: string): Promise<unknown> {
	const r = await (await request.newContext()).get(`${API}${caminho}`, {
		headers: { Authorization: `Bearer ${await token(page)}` },
	})
	expect(r.status(), caminho).toBe(200)
	return r.json()
}

/** A data de daqui a `dias` dias, em DD/MM/AAAA no fuso da DW (UTC−3). */
function dataEm(dias: number): string {
	const d = new Date(Date.now() + dias * 86_400_000)
	return new Intl.DateTimeFormat('pt-BR', {
		timeZone: 'America/Fortaleza',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
	}).format(d)
}

async function cadastrarCliente(
	page: Page,
	c: { nome: string; cpf: string; telefone: string },
): Promise<string> {
	await page.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await page.getByRole('button', { name: 'Novo cliente' }).click()
	await page.getByRole('textbox', { name: 'Nome completo' }).fill(c.nome)
	await page.getByRole('textbox', { name: 'CPF', exact: true }).fill(c.cpf)
	await page.getByRole('textbox', { name: 'Telefone' }).fill(c.telefone)
	await page.getByRole('textbox', { name: 'E-mail' }).fill(`${c.cpf}@exemplo.com.br`)
	await page.getByRole('combobox', { name: 'Estado civil' }).selectOption({ label: 'Solteiro(a)' })
	await page.getByRole('combobox', { name: 'É o primeiro imóvel do cliente?' }).selectOption({ label: 'Sim' })
	await page.getByRole('button', { name: 'Criar cliente' }).click()
	await expect(page.getByRole('heading', { level: 1, name: c.nome })).toBeVisible()
	return page.url()
}

async function registrarInteresse(page: Page): Promise<void> {
	await page
		.getByRole('region', { name: 'Imóvel de interesse' })
		.getByRole('button', { name: 'Registrar interesse' })
		.click()
	const cartao = page.getByRole('article', { name: EMPREENDIMENTO })
	await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
	await cartao.getByRole('button', { name: 'Registrar interesse' }).click()
	await expect(page.getByRole('tab', { name: 'Interesses 1' })).toBeVisible()
}

/** Do cadastro ao processo com o correspondente: interesse, negociação, renda formal, primeira leva e sinalização. */
async function ateOCorrespondente(
	page: Page,
	c: { nome: string; cpf: string; telefone: string },
): Promise<string> {
	const clienteUrl = await cadastrarCliente(page, c)
	await registrarInteresse(page)
	await page
		.getByRole('region', { name: 'Próximo passo' })
		.getByRole('button', { name: 'Iniciar negociação' })
		.click()
	const cartao = page.getByRole('article', { name: EMPREENDIMENTO })
	await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
	await cartao.getByRole('button', { name: 'Iniciar negociação' }).click()
	await expect(page).toHaveURL(/\/dwhub\/negociacoes\/[0-9a-f-]{36}$/)
	await page.goto(clienteUrl)
	await page.getByRole('tab', { name: /^Documentos/ }).click()
	await page
		.getByRole('region', { name: 'Renda do cliente' })
		.getByRole('button', { name: 'Declarar renda' })
		.click()
	const renda = page.getByRole('dialog', { name: 'Declarar renda' })
	await renda.getByLabel('Tipo de renda').selectOption('Formal')
	await renda.getByLabel('Renda mensal (opcional)').fill('3000')
	await renda.getByRole('button', { name: 'Salvar renda' }).click()
	for (const [i, tipo] of PRIMEIRA_LEVA.entries()) {
		const linha = page
			.locator('.dwhub-linha-documento', { hasText: tipo })
			.filter({ has: page.getByRole('button', { name: 'Anexar' }) })
			.first()
		await linha.getByRole('button', { name: 'Anexar' }).click()
		const modal = page.getByRole('dialog', { name: 'Anexar novo documento' })
		await modal
			.locator('input[type="file"]')
			.setInputFiles({ ...pdf('documento.pdf'), name: `doc-${i + 1}.pdf` })
		await modal.getByRole('button', { name: 'Anexar ao processo' }).click()
		await expect(modal).toHaveCount(0)
	}
	await page.getByRole('tab', { name: 'Resumo' }).click()
	await page
		.getByRole('region', { name: 'Próximo passo' })
		.getByRole('button', { name: 'Documentação anexada' })
		.click()
	await expect(page.getByRole('region', { name: 'Próximo passo' })).toContainText(
		'está cuidando do financiamento',
	)
	return clienteUrl
}

test('1 · visita: agendar, reagendar e cancelar (B05)', async ({ browser }) => {
	const marcos = await entrar(browser, CORRETOR.email)
	const cliente = { nome: 'Vera Visita', cpf: '39053344705', telefone: '83988880001' }
	await cadastrarCliente(marcos, cliente)
	await registrarInteresse(marcos)
	await marcos.goto('/dwhub/interesses')
	const linha = () => marcos.locator('.dwhub-linha-interesse', { hasText: cliente.nome })
	await linha().getByRole('button', { name: 'Registrar contato' }).click()
	await expect(linha()).toContainText('Contato realizado')

	await linha().getByRole('button', { name: 'Agendar visita' }).click()
	const agendar = marcos.getByRole('dialog', { name: 'Agendar visita' })
	await agendar.getByLabel('Data', { exact: true }).fill(dataEm(1))
	await agendar.getByLabel('Hora', { exact: true }).fill('10:00')
	await agendar.getByLabel('Ponto de encontro').fill('Stand de vendas do Jardim')
	await agendar.getByRole('button', { name: 'Agendar e avisar cliente' }).click()
	await expect(agendar).toHaveCount(0)
	await expect(linha()).toContainText('Visita agendada')

	await linha().getByRole('button', { name: 'Reagendar' }).click()
	const visita = marcos.getByRole('dialog', { name: `Visita de ${cliente.nome}` })
	await visita.getByRole('textbox', { name: 'Nova data' }).fill(dataEm(2))
	await visita.getByRole('textbox', { name: 'Nova hora' }).fill('11:00')
	await visita.getByLabel('Motivo (vai na mensagem ao cliente)').fill('A cliente pediu para mudar o dia.')
	await visita.getByRole('button', { name: 'Salvar e avisar cliente' }).click()
	await expect(visita).toHaveCount(0)
	await expect(linha()).toContainText('Visita agendada')

	await linha().getByRole('button', { name: 'Cancelar' }).click()
	const cancelar = marcos.getByRole('dialog', { name: `Visita de ${cliente.nome}` })
	await cancelar.getByRole('radio', { name: /^Cancelar a visita/ }).check()
	await cancelar.getByLabel(/Motivo/).fill('A cliente desistiu de visitar.')
	await cancelar.getByRole('button', { name: 'Cancelar a visita' }).click()
	await expect(cancelar).toHaveCount(0)
	await expect(linha()).toContainText('Contato realizado')
})

test('2 · crédito recusado: o processo encerra e o corretor vê (C02 → B16)', async ({ browser }) => {
	const marcos = await entrar(browser, CORRETOR.email)
	const cliente = { nome: 'Rui Recusado', cpf: '12345678909', telefone: '83988880002' }
	const clienteUrl = await ateOCorrespondente(marcos, cliente)

	const rita = await entrar(browser, CORRESPONDENTE.email)
	await rita.getByRole('navigation').getByRole('link', { name: 'Financiamentos' }).click()
	await rita.getByRole('link', { name: cliente.nome, exact: true }).click()
	// a análise, qualquer que seja o resultado, espera a primeira leva aprovada pelo correspondente (task 105)
	await aprovarNaC03(rita, PRIMEIRA_LEVA)
	await rita.getByRole('tab', { name: 'Etapas' }).click()
	await rita
		.getByRole('region', { name: 'O que fazer agora' })
		.getByRole('button', { name: 'Registrar análise de crédito' })
		.click()
	const dialogo = rita.getByRole('dialog', { name: 'Registrar análise de crédito' })
	await dialogo.getByLabel('Resultado').selectOption('RECUSADO')
	await dialogo.getByRole('button', { name: 'Registrar análise' }).click()
	await expect(
		rita.getByText('Análise registrada. O processo foi encerrado, e o corretor foi avisado.'),
	).toBeVisible()

	await marcos.goto(clienteUrl)
	await expect(marcos.getByRole('region', { name: 'Próximo passo' })).toContainText('Crédito não aprovado')
})

test('3 · desistência: aviso, a Gerente mantém; novo aviso, a Gerente cancela (B08 → A06)', async ({
	browser,
}) => {
	const marcos = await entrar(browser, CORRETOR.email)
	await marcos.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await marcos.getByRole('link', { name: 'Bruno Correção', exact: true }).first().click()
	await expect(marcos).toHaveURL(/\/dwhub\/clientes\/[0-9a-f-]{36}/)
	const clienteId = /clientes\/([0-9a-f-]{36})/.exec(marcos.url())?.[1] ?? ''
	const detalhe = (await lerApi(marcos, `/hub/admin/clientes/${clienteId}`)) as { negociacaoId?: string }
	const negociacaoUrl = `/dwhub/negociacoes/${detalhe.negociacaoId}`

	await marcos.goto(negociacaoUrl)
	await marcos
		.getByRole('region', { name: 'Financiamento' })
		.getByRole('button', { name: 'Registrar contrato assinado' })
		.click()
	await expect(marcos.getByRole('banner')).toContainText('Contrato assinado')

	const avisar = async (motivo: string, botao: RegExp) => {
		await marcos.getByRole('button', { name: botao }).click()
		const dialogo = marcos.getByRole('dialog', { name: /Avisar o Gerente/ })
		await dialogo.getByLabel(/Motivo/).fill(motivo)
		await dialogo.getByRole('button', { name: 'Avisar o Gerente' }).click()
		await expect(marcos.getByText(/^Aviso enviado/).first()).toBeVisible()
	}
	await avisar('O cliente perdeu o emprego e quer desistir.', /^Avisar o Gerente que o cliente quer desistir/)

	const gerente = await entrar(browser, GERENTE)
	await gerente.goto(negociacaoUrl)
	await expect(gerente.getByText(/avisou em .* que o cliente quer desistir/)).toBeVisible()
	await gerente.getByRole('button', { name: 'Manter venda' }).click()
	const manter = gerente.getByRole('dialog', { name: 'Manter a venda' })
	await manter.getByLabel('O que foi combinado').fill('Conversamos e ele vai seguir com a compra.')
	await manter.getByRole('button', { name: 'Manter venda' }).click()
	await expect(gerente.getByText(/Venda mantida/)).toBeVisible()

	await marcos.reload()
	await avisar('Agora o cliente confirmou que vai desistir.', /^Avisar de novo/)
	await gerente.reload()
	await gerente.getByRole('button', { name: 'Cancelar negociação' }).click()
	const cancelar = gerente.getByRole('dialog', { name: 'Cancelar negociação' })
	await cancelar.getByLabel(/Motivo/).fill('Desistência confirmada pelo cliente.')
	await cancelar.getByRole('button', { name: 'Cancelar negociação' }).click()
	await expect(gerente.getByRole('banner').first()).toContainText('Cancelada')
})

test('4 · desativar corretor com carteira, passando a carga (D03)', async ({ browser }) => {
	const bruno = await entrar(browser, BRUNO.email)
	await cadastrarCliente(bruno, { nome: 'Bia do Bruno', cpf: '98765432100', telefone: '83988880003' })

	const gerente = await entrar(browser, GERENTE)
	await gerente.goto('/dwhub/equipe')
	const linha = gerente.getByRole('row').filter({ hasText: BRUNO.nome })
	await linha.getByRole('button', { name: 'Desativar', exact: true }).click()
	const dialogo = gerente.getByRole('dialog', { name: `Desativar ${BRUNO.nome}` })
	await dialogo.getByLabel('Quem recebe a carteira').selectOption({ label: CORRETOR.nome })
	await dialogo.getByRole('button', { name: 'Desativar e transferir' }).click()
	await expect(dialogo).toHaveCount(0)
	await expect(gerente.getByRole('row').filter({ hasText: BRUNO.nome })).toContainText('Desativado')

	const marcos = await entrar(browser, CORRETOR.email)
	await marcos.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await expect(marcos.getByRole('link', { name: 'Bia do Bruno', exact: true })).toBeVisible()

	const outra = await (await browser.newContext()).newPage()
	await outra.goto('/dwhub/login')
	await outra.getByLabel('E-mail').fill(BRUNO.email)
	await outra.getByLabel('Senha').fill(SENHA)
	await outra.getByRole('button', { name: /^Entrar$/ }).click()
	// O Auth não conhece o `ativo`: o login passa, a API responde 403 CONTA_DESATIVADA e o site leva ao aviso.
	await expect(outra).toHaveURL(/\/dwhub\/conta-desativada/, { timeout: 30_000 })
	await expect(outra.getByRole('heading', { name: 'Sua conta está desativada' })).toBeVisible()
	await expect(outra.getByText(BRUNO.email)).toBeVisible()
})

test('5 · trocar o papel de alguém da equipe (D03.6)', async ({ browser }) => {
	const gerente = await entrar(browser, GERENTE)
	await gerente.goto('/dwhub/equipe')
	await gerente
		.getByRole('row')
		.filter({ hasText: CARLA.nome })
		.getByRole('button', { name: 'Trocar papel' })
		.click()
	const dialogo = gerente.getByRole('dialog', { name: `Trocar o papel de ${CARLA.nome}` })
	await dialogo.getByLabel('Papel').selectOption('CORRETOR')
	await dialogo.getByRole('button', { name: 'Trocar papel' }).click()
	await expect(dialogo).toHaveCount(0)
	await expect(gerente.getByRole('row').filter({ hasText: CARLA.nome })).toContainText('Corretor')

	const carla = await entrar(browser, CARLA.email)
	await expect(carla.getByRole('navigation').getByRole('link', { name: 'Imóveis' })).toBeVisible()
})

test('6 · convite completo: convidar, criar a senha e entrar (D03 → tela 04)', async ({ browser }) => {
	const gerente = await entrar(browser, GERENTE)
	await gerente.goto('/dwhub/equipe')
	await gerente.getByRole('navigation').getByRole('button', { name: 'Convidar usuário' }).click()
	const convidar = gerente.getByRole('dialog', { name: 'Convidar usuário' })
	await convidar.getByLabel('Nome').fill('Paula Nova')
	await convidar.getByLabel('E-mail').fill('paula.nova@dwaprova.dev')
	await convidar.getByLabel('Perfil').selectOption('CORRETOR')
	await convidar.getByRole('button', { name: 'Enviar convite' }).click()
	const link = await gerente
		.getByRole('dialog', { name: 'Link do convite' })
		.getByRole('textbox', { name: 'Link do convite' })
		.inputValue()
	expect(link).toContain('/dwhub/convite/')
	// task 102.1: o `HUB_URL` com `/dwhub` no fim mandava o convite a `/dwhub/dwhub/…`, um 404
	expect(link).not.toContain('/dwhub/dwhub')

	const paula = await (await browser.newContext()).newPage()
	expect((await paula.goto(link))?.status()).toBe(200)
	// task 106.8: o e-mail do convite aparece como texto; ninguém o digita de novo
	await expect(paula.getByText('paula.nova@dwaprova.dev')).toBeVisible()
	await expect(paula.getByLabel('Confirmar e-mail')).toHaveCount(0)
	await paula.getByLabel('CRECI').fill('12345-F')
	await paula.getByLabel('WhatsApp').fill('83988880004')
	await paula.getByLabel('CPF').fill('71428793860')
	// uma senha só dela: o Supabase de mentira guarda a senha que a Admin API recebe, e o login confere essa
	// (review da task 102: com a senha única do percurso, o teste passava sem provar a senha criada)
	const SENHA_DA_PAULA = 'Convite#Paula2026'
	await paula.getByLabel('Nova senha').fill(SENHA_DA_PAULA)
	await paula.getByLabel('Confirmar senha').fill(SENHA_DA_PAULA)
	const [aceite] = await Promise.all([
		// o POST, não o preflight OPTIONS (3400 → 3401 é outra origem; review da #298)
		paula.waitForResponse(
			r =>
				r.request().method() === 'POST' &&
				/\/equipe\/convites\/[^/]+\/aceitar$/.test(new URL(r.url()).pathname),
		),
		paula.getByRole('button', { name: /Criar acesso/ }).click(),
	])
	expect(aceite.status()).toBe(200)

	const comASenhaDoPercurso = await (await browser.newContext()).newPage()
	await comASenhaDoPercurso.goto('/dwhub/login')
	await comASenhaDoPercurso.getByLabel('E-mail').fill('paula.nova@dwaprova.dev')
	await comASenhaDoPercurso.getByLabel('Senha').fill(SENHA)
	await comASenhaDoPercurso.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(comASenhaDoPercurso.locator('.dwhub-login-erro')).toContainText('E-mail ou senha incorretos')

	const entrou = await entrar(browser, 'paula.nova@dwaprova.dev', SENHA_DA_PAULA)
	await expect(entrou).toHaveURL(/\/dwhub/)
	await expect(entrou.getByRole('navigation').getByRole('link', { name: 'Imóveis' })).toBeVisible()
})

test('7 · pedido do titular (LGPD): registrar, confirmar identidade e responder (A15/A16)', async ({
	browser,
}) => {
	const gerente = await entrar(browser, GERENTE)
	await gerente.goto('/dwhub/pedidos-do-titular')
	await gerente.getByRole('navigation').getByRole('button', { name: 'Registrar pedido' }).click()
	const registrar = gerente.getByRole('dialog', { name: 'Registrar pedido do titular' })
	await registrar.getByRole('textbox', { name: 'Titular', exact: true }).fill('Ana Paula')
	await registrar.getByRole('button', { name: /^Ana Paula Percurso.* · CPF/ }).click()
	await registrar.getByLabel('Tipo do pedido').selectOption('CORRECAO')
	await registrar.getByLabel('O que o titular pediu').fill('Corrigir o e-mail cadastrado.')
	await registrar.getByRole('button', { name: 'Registrar pedido' }).click()
	await expect(gerente).toHaveURL(/\/dwhub\/pedidos-do-titular\/[0-9a-f-]{36}/)

	await gerente.getByRole('button', { name: 'Confirmar identidade' }).click()
	const identidade = gerente.getByRole('dialog', { name: 'Confirmar identidade' })
	// o <input type="radio"> fica sob o desenho da opção: clica-se no texto, como a pessoa faz
	await identidade.getByText(/^Contato cadastrado/).click()
	await identidade.getByRole('button', { name: 'Confirmar identidade' }).click()
	await expect(identidade).toHaveCount(0)
	await gerente.getByRole('button', { name: 'Iniciar análise' }).click()
	await gerente.getByRole('button', { name: 'Enviar resposta' }).click()
	const resposta = gerente.getByRole('dialog', { name: 'Enviar resposta' })
	await resposta.getByLabel('Resposta ao titular').fill('O seu e-mail foi corrigido no cadastro.')
	await resposta.getByRole('button', { name: 'Enviar resposta' }).click()
	await expect(gerente.getByText(/Respondido em/)).toBeVisible()
})

test('8 · download carimbado com finalidade e o registro no histórico (C03 → B09)', async ({ browser }) => {
	const marcos = await entrar(browser, CORRETOR.email)
	await marcos.getByRole('navigation').getByRole('link', { name: 'Clientes' }).click()
	await marcos.getByRole('link', { name: 'Ana Paula Percurso', exact: true }).first().click()
	await expect(marcos).toHaveURL(/\/dwhub\/clientes\/[0-9a-f-]{36}/)
	const clienteId = /clientes\/([0-9a-f-]{36})/.exec(marcos.url())?.[1] ?? ''
	const detalhe = (await lerApi(marcos, `/hub/admin/clientes/${clienteId}`)) as { negociacaoId?: string }
	const negociacao = JSON.stringify(await lerApi(marcos, `/hub/corretor/negociacoes/${detalhe.negociacaoId}`))
	const processoId = /"processoId":"([0-9a-f-]{36})"/.exec(negociacao)?.[1] ?? ''

	// O processo pode já ter saído da lista de Financiamentos (conformidade): a Rita abre pela URL dele
	const rita = await entrar(browser, CORRESPONDENTE.email)
	await rita.goto(`/dwhub/financiamentos/${processoId}?aba=DOCUMENTOS`)
	await rita
		.getByRole('region', { name: 'Documentos' })
		.locator('a[href*="/dwhub/documentos/"]')
		.first()
		.click()
	await expect(rita).toHaveURL(/\/dwhub\/documentos\/[0-9a-f-]{36}/)
	await rita
		.getByRole('region', { name: 'Visualizador' })
		.getByRole('button', { name: 'Baixar para enviar ao banco' })
		.click()
	const dialogo = rita.getByRole('dialog', { name: 'Baixar documento' })
	const baixou = rita.waitForEvent('download')
	await dialogo.getByRole('button', { name: 'Baixar e registrar' }).click()
	expect((await baixou).suggestedFilename()).toMatch(/\.pdf$/)

	// O histórico da B09 só mostra acesso de corretor (HistoricoDosDocumentos.ts:141-146); o download do
	// correspondente fica nos eventos do documento, que a Gerente lê.
	const documentoId = /documentos\/([0-9a-f-]{36})/.exec(rita.url())?.[1] ?? ''
	const gerente = await entrar(browser, GERENTE)
	const eventos = JSON.stringify(await lerApi(gerente, `/documentos/${documentoId}/eventos`))
	expect(eventos).toMatch(/DOWNLOAD|BAIXADO/)
	expect(eventos).toContain('ENVIAR_CAIXA')
})

test('9 · definir a meta do corretor (desempenho)', async ({ browser }) => {
	const gerente = await entrar(browser, GERENTE)
	await gerente.goto('/dwhub/desempenho')
	await gerente
		.getByRole('row')
		.filter({ hasText: CORRETOR.nome })
		.getByRole('button', { name: 'Definir meta' })
		.click()
	const dialogo = gerente.getByRole('dialog', { name: `Meta de ${CORRETOR.nome}` })
	await dialogo.getByLabel('Vendas no mês').fill('3')
	await dialogo.getByRole('button', { name: 'Salvar meta' }).click()
	await expect(dialogo).toHaveCount(0)
	await expect(gerente.getByRole('row').filter({ hasText: CORRETOR.nome })).toContainText('de 3')
})

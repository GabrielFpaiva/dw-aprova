import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type BrowserContext, expect, type Page, test } from '@playwright/test'

/**
 * O percurso da reunião de 29/09, de ponta a ponta (spec
 * `docs/superpowers/specs/2026-09-29-supertask-reuniao-corretor-correspondente.md`, seção 1): um
 * corretor e um correspondente levam um cliente do cadastro à entrega do imóvel, pelas telas, contra
 * a **API local de verdade** — nenhum `page.route` para a API.
 *
 * Como rodar e o que é simulado: `e2e/README-percurso.md`. Em uma linha, de dentro de `packages/site`:
 *   PERCURSO_DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/<banco local>' \
 *     flock /tmp/claude-0/e2e.lock env NODE_USE_ENV_PROXY=1 bun x playwright test -c playwright.percurso.config.ts
 *
 * Um teste por passo da tabela, em série: se um passo quebra, os seguintes não rodam, porque cada
 * um parte do estado que o anterior deixou. O corretor e o correspondente têm cada um o seu
 * navegador (contexto), abertos uma vez e usados até o fim, como duas pessoas na mesma reunião.
 */

/** As contas de `packages/api/scripts/percurso/contas.ts`, que a semente grava. */
const SENHA = 'Percurso#2026'
const CORRETOR = { email: 'corretor.percurso@dwaprova.dev', nome: 'Marcos Corretor' }
const CORRESPONDENTE = { email: 'correspondente.percurso@dwaprova.dev', nome: 'Rita Correspondente' }
const EMPREENDIMENTO = 'Residencial Percurso'
/** Task 93: sem unidade, o imóvel do cliente é o empreendimento com a preferência de andar. */
const ANDAR = 'Térreo'
const PROTOCOLO = 'PROTO-2026-0001'

const CLIENTE = {
	nome: 'Ana Paula Percurso',
	cpf: '52998224725',
	telefone: '83999994821',
	email: 'ana.percurso@example.com',
}

const pdf = (arquivo: string) => ({
	name: arquivo,
	mimeType: 'application/pdf',
	buffer: readFileSync(join(__dirname, 'fixtures', arquivo)),
})

/** A primeira leva de quem declara renda formal: o que a sinalização do passo 6 exige. */
const PRIMEIRA_LEVA = [
	'Documento de identidade (RG, CPF ou carteira de motorista)',
	'Comprovante de residência',
	'Contracheque',
	'Contracheque',
] as const

async function entrar(page: Page, email: string): Promise<void> {
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill(email)
	await page.getByLabel('Senha').fill(SENHA)
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
}

test.describe.configure({ mode: 'serial' })

test.describe('Percurso da reunião · corretor e correspondente', () => {
	let corretor: Page
	let correspondente: Page
	const contextos: BrowserContext[] = []
	/** Preenchidos no caminho: as telas seguintes abrem pelas próprias URLs quando é o outro papel. */
	let clienteUrl = ''
	let negociacaoUrl = ''
	let processoUrl = ''

	/** Um navegador por pessoa: a sessão do Supabase fica no `localStorage` de cada contexto. */
	test.beforeAll(async ({ browser }) => {
		for (const contexto of [await browser.newContext(), await browser.newContext()]) contextos.push(contexto)
		const [doCorretor, doCorrespondente] = contextos as [BrowserContext, BrowserContext]
		corretor = await doCorretor.newPage()
		correspondente = await doCorrespondente.newPage()
	})

	test.afterAll(async () => {
		for (const contexto of contextos) await contexto.close()
	})

	test('1 · corretor entra no Hub e vê a visão geral (Login → B01)', async () => {
		await entrar(corretor, CORRETOR.email)
		await expect(corretor.getByRole('heading', { level: 1, name: /Marcos/ })).toBeVisible()
		await expect(corretor.getByRole('region', { name: 'SEUS CLIENTES' })).toBeVisible()
	})

	test('2 · cadastra o cliente (B14)', async () => {
		await corretor.getByRole('link', { name: 'Clientes' }).click()
		await corretor.getByRole('button', { name: 'Novo cliente' }).click()
		await expect(corretor.getByRole('heading', { level: 1, name: 'Novo cliente' })).toBeVisible()

		await corretor.getByRole('textbox', { name: 'Nome completo' }).fill(CLIENTE.nome)
		await corretor.getByRole('textbox', { name: 'CPF', exact: true }).fill(CLIENTE.cpf)
		await corretor.getByRole('textbox', { name: 'Telefone' }).fill(CLIENTE.telefone)
		await corretor.getByRole('textbox', { name: 'E-mail' }).fill(CLIENTE.email)
		await corretor.getByRole('combobox', { name: 'Estado civil' }).selectOption({ label: 'Solteiro(a)' })
		await corretor
			.getByRole('combobox', { name: 'É o primeiro imóvel do cliente?' })
			.selectOption({ label: 'Sim' })
		await corretor.getByRole('button', { name: 'Criar cliente' }).click()

		await expect(corretor.getByRole('heading', { level: 1, name: CLIENTE.nome })).toBeVisible()
		await expect(corretor).toHaveURL(/\/dwhub\/clientes\/[0-9a-f-]{36}$/)
		clienteUrl = corretor.url()
	})

	/** Task 93 (reunião de 08/10): sem unidade, o corretor escolhe o empreendimento e a preferência de andar. */
	test('3 · registra interesse no empreendimento, com a preferência de andar (B16 → B10)', async () => {
		await corretor
			.getByRole('region', { name: 'Imóvel de interesse' })
			.getByRole('button', { name: 'Registrar interesse' })
			.click()
		await expect(corretor.getByRole('heading', { level: 1, name: 'Imóveis' })).toBeVisible()
		const cartao = corretor.getByRole('article', { name: EMPREENDIMENTO })
		await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
		await cartao.getByRole('button', { name: 'Registrar interesse' }).click()

		await expect(corretor).toHaveURL(clienteUrl)
		const imovel = corretor.getByRole('region', { name: 'Imóvel de interesse' })
		await expect(imovel).toContainText(EMPREENDIMENTO)
		await expect(imovel).toContainText(ANDAR)
		await expect(corretor.getByRole('tab', { name: 'Interesses 1' })).toBeVisible()
	})

	test('4 · abre a negociação no empreendimento (B10 → B08)', async () => {
		await corretor
			.getByRole('region', { name: 'Próximo passo' })
			.getByRole('button', { name: 'Iniciar negociação' })
			.click()
		await expect(corretor.getByRole('heading', { level: 1, name: 'Imóveis' })).toBeVisible()
		const cartao = corretor.getByRole('article', { name: EMPREENDIMENTO })
		await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
		await cartao.getByRole('button', { name: 'Iniciar negociação' }).click()

		await expect(corretor).toHaveURL(/\/dwhub\/negociacoes\/[0-9a-f-]{36}$/)
		negociacaoUrl = corretor.url()
		await expect(corretor.getByRole('banner')).toContainText('Negociação iniciada')
		await expect(corretor.getByRole('banner')).toContainText(`${EMPREENDIMENTO} · ${ANDAR}`)
	})

	test('5 · declara a renda e anexa a primeira leva no modal (B16 → Documentos)', async () => {
		await corretor.goto(clienteUrl)
		await corretor.getByRole('tab', { name: /^Documentos/ }).click()

		const renda = corretor.getByRole('region', { name: 'Renda do cliente' })
		await renda.getByRole('button', { name: 'Declarar renda' }).click()
		const dialogo = corretor.getByRole('dialog', { name: 'Declarar renda' })
		await dialogo.getByLabel('Tipo de renda').selectOption('Formal')
		// a máscara digita reais: "3500" é R$ 3.500
		await dialogo.getByLabel('Renda mensal (opcional)').fill('3500')
		await expect(dialogo.getByLabel('Renda mensal (opcional)')).toHaveValue('R$ 3.500')
		await dialogo.getByRole('button', { name: 'Salvar renda' }).click()
		await expect(renda).toContainText('Formal · R$ 3.500 por mês')

		for (const [i, tipo] of PRIMEIRA_LEVA.entries()) {
			// a primeira linha do tipo que ainda pede anexo: o segundo contracheque cai na segunda linha
			const linha = corretor
				.locator('.dwhub-linha-documento', { hasText: tipo })
				.filter({ has: corretor.getByRole('button', { name: 'Anexar' }) })
				.first()
			await linha.getByRole('button', { name: 'Anexar' }).click()
			const modal = corretor.getByRole('dialog', { name: 'Anexar novo documento' })
			await modal
				.locator('input[type="file"]')
				.setInputFiles({ ...pdf('documento.pdf'), name: `documento-${i + 1}.pdf` })
			await modal.getByRole('button', { name: 'Anexar ao processo' }).click()
			await expect(modal).toHaveCount(0)
			// ainda não há correspondente na negociação: o aviso não promete que alguém foi avisado
			await expect(corretor.getByRole('status').last()).toHaveText(`${tipo} anexado.`)
		}

		await expect(corretor.getByRole('tab', { name: 'Documentos 4' })).toBeVisible()
		await expect(corretor.locator('.dwhub-linha-documento', { hasText: 'Em revisão' })).toHaveCount(4)
	})

	test('6 · sinaliza "documentação anexada" e o processo nasce com o correspondente (B16)', async () => {
		await corretor.getByRole('tab', { name: 'Resumo' }).click()
		const proximo = corretor.getByRole('region', { name: 'Próximo passo' })
		await expect(proximo).toContainText('Enviar ao correspondente')
		await proximo.getByRole('button', { name: 'Documentação anexada' }).click()

		await expect(proximo).toContainText(`${CORRESPONDENTE.nome} está cuidando do financiamento.`)
		await expect(corretor.getByRole('banner')).toContainText('Financiamento em andamento')
	})
	test('7 · correspondente vê o processo na fila e abre (C01 → C02)', async () => {
		await entrar(correspondente, CORRESPONDENTE.email)
		await expect(correspondente.getByRole('heading', { level: 1, name: /Rita/ })).toBeVisible()
		const fila = correspondente.getByRole('region', { name: 'Sua fila' })
		await expect(fila.getByRole('row', { name: new RegExp(CLIENTE.nome) })).toContainText(
			`${EMPREENDIMENTO} · ${ANDAR}`,
		)

		// o processo em documentos recebidos espera a análise de crédito (task 65): a fila o põe em "Analisar
		// crédito". O percurso entra pela lista de financiamentos, como antes
		await correspondente.getByRole('link', { name: 'Financiamentos' }).click()
		await correspondente.getByRole('link', { name: CLIENTE.nome }).click()
		await expect(correspondente).toHaveURL(/\/dwhub\/financiamentos\/[0-9a-f-]{36}$/)
		await expect(correspondente.getByRole('heading', { level: 1, name: CLIENTE.nome })).toBeVisible()
		await expect(correspondente.getByRole('banner')).toContainText(`${EMPREENDIMENTO} · ${ANDAR}`)
		processoUrl = correspondente.url()
	})

	test('8 · abre cada documento no visualizador e aprova (C03)', async () => {
		// a C02 lista os dois contracheques: cada volta abre o primeiro do tipo que ainda não foi aprovado
		for (const [i, tipo] of PRIMEIRA_LEVA.entries()) {
			await correspondente.getByRole('tab', { name: /^Documentos/ }).click()
			const doTipo = correspondente
				.getByRole('region', { name: 'Documentos' })
				.getByRole('listitem')
				.filter({ has: correspondente.getByRole('link', { name: tipo, exact: true }) })
			await doTipo.filter({ hasNotText: 'Aprovado' }).first().getByRole('link').click()

			await expect(correspondente.getByRole('heading', { level: 1, name: tipo })).toBeVisible()
			// o visualizador baixa o arquivo pela API (que lê do storage) e mostra num blob
			await expect(
				correspondente.getByRole('region', { name: 'Visualizador' }).locator('iframe'),
			).toHaveAttribute('src', /^blob:/)
			await correspondente
				.getByRole('region', { name: 'Decisão' })
				.getByRole('button', { name: 'Aprovar documento' })
				.click()

			await expect(correspondente).toHaveURL(/aba=DOCUMENTOS/)
			const aprovadosDoTipo = PRIMEIRA_LEVA.slice(0, i + 1).filter(t => t === tipo).length
			await expect(doTipo.filter({ hasText: 'Aprovado' })).toHaveCount(aprovadosDoTipo)
		}
		await expect(
			correspondente
				.getByRole('region', { name: 'Documentos' })
				.getByRole('listitem')
				.filter({ hasText: 'Aprovado' }),
		).toHaveCount(PRIMEIRA_LEVA.length)
	})

	/**
	 * Task 65: a análise de crédito virou etapa entre os documentos e a simulação. Com os documentos
	 * aprovados, a C02 oferece só "Registrar análise de crédito"; o aprovado leva o processo ao crédito
	 * aprovado, e então a simulação é oferecida. Não é um passo da tabela da spec do percurso (que é de
	 * antes da task): entra entre o 8 e o 9 sem renumerar.
	 */
	test('8b · registra a análise de crédito aprovada (C02)', async () => {
		const agora = correspondente.getByRole('region', { name: 'O que fazer agora' })
		await expect(agora.getByRole('button', { name: 'Cadastrar nova simulação' })).toHaveCount(0)
		await agora.getByRole('button', { name: 'Registrar análise de crédito' }).click()

		const dialogo = correspondente.getByRole('dialog', { name: 'Registrar análise de crédito' })
		await dialogo.getByLabel('Resultado').selectOption('APROVADO_30')
		await dialogo.getByRole('button', { name: 'Registrar análise' }).click()

		await expect(dialogo).toHaveCount(0)
		await expect(
			correspondente.getByText('Crédito aprovado. O processo segue para a simulação.'),
		).toBeVisible()
		// o passo 8 deixou a C02 na aba Documentos
		await correspondente.getByRole('tab', { name: 'Etapas' }).click()
		await expect(
			correspondente
				.getByRole('region', { name: 'Etapas' })
				.getByRole('listitem')
				.filter({ hasText: 'Análise de crédito' }),
		).toContainText(`Aprovado · 30% do imóvel · ${CORRESPONDENTE.nome}`)
		await expect(agora.getByRole('button', { name: 'Cadastrar nova simulação' })).toBeVisible()
	})

	test('9 · anexa o PDF da simulação, confere e salva (C04)', async () => {
		await correspondente
			.getByRole('region', { name: 'O que fazer agora' })
			.getByRole('button', { name: 'Cadastrar nova simulação' })
			.click()
		await expect(correspondente.getByRole('heading', { level: 1, name: 'Cadastrar simulação' })).toBeVisible()

		await correspondente
			.getByRole('region', { name: 'Anexar PDF da simulação' })
			.locator('input[type="file"]')
			.setInputFiles(pdf('simulacao.pdf'))

		// o leitor da API preenche os campos do PDF sintético e a tela troca para a conferência
		await expect(correspondente.getByRole('tab', { name: 'Dados da simulação' })).toHaveAttribute(
			'aria-selected',
			'true',
		)
		await expect(correspondente.getByRole('textbox', { name: 'Valor financiado' })).toHaveValue('R$ 145.000')
		await expect(correspondente.getByRole('textbox', { name: '1ª prestação' })).toHaveValue('R$ 849,31')

		// dois "Salvar simulação": o da navbar e o do rodapé do formulário
		await correspondente.getByRole('button', { name: 'Salvar simulação' }).last().click()

		await expect(correspondente).toHaveURL(processoUrl)
		await expect(correspondente.getByRole('tab', { name: 'Simulações 1' })).toBeVisible()
		await expect(
			correspondente
				.getByRole('region', { name: 'Etapas' })
				.getByRole('listitem')
				.filter({ hasText: 'Simulação' }),
		).toContainText('parcela estimada de R$ 849,31')
	})

	test('10 · corretor registra o aceite da simulação → aguardando assinatura (B16 → Financiamento)', async () => {
		await corretor.goto(clienteUrl)
		const proximo = corretor.getByRole('region', { name: 'Próximo passo' })
		await expect(proximo).toContainText('Simulação pronta')
		await expect(proximo.getByRole('button', { name: 'Cliente aceitou' })).toBeVisible()

		await corretor.getByRole('tab', { name: 'Financiamento' }).click()
		const financiamento = corretor.getByRole('region', { name: 'Financiamento' })
		await expect(financiamento).toContainText('Simulação pronta')
		await expect(financiamento).toContainText('R$ 849,31')

		// "Ver PDF" abre o PDF que o correspondente anexou numa aba nova, lido do storage pela API
		const [resposta, aba] = await Promise.all([
			corretor.waitForResponse(r => /\/simulacoes\/[0-9a-f-]{36}\/pdf$/.test(r.url())),
			corretor.context().waitForEvent('page'),
			financiamento.getByRole('button', { name: 'Ver PDF' }).click(),
		])
		expect(resposta.status()).toBe(200)
		expect(resposta.headers()['content-type']).toContain('application/pdf')
		await aba.close()

		await financiamento.getByRole('button', { name: 'Cliente aceitou a simulação' }).click()

		await expect(financiamento).toContainText('Aguardando assinatura')
		await expect(financiamento.getByRole('button', { name: 'Cliente aceitou a simulação' })).toHaveCount(0)
	})

	test('10.1 · libera o formulário para assinar (C02), e o corretor o baixa (B16 → Financiamento)', async () => {
		await correspondente.goto(processoUrl)
		const acoes = correspondente.getByRole('region', { name: 'O que fazer agora' })
		// task 03: sem o assinado, o envio ao banco não aparece
		await expect(acoes.getByRole('button', { name: 'Registrar envio externo' })).toHaveCount(0)
		const [seletor] = await Promise.all([
			correspondente.waitForEvent('filechooser'),
			acoes.getByRole('button', { name: 'Liberar formulário' }).click(),
		])
		await seletor.setFiles(pdf('documento.pdf'))
		await expect(correspondente.getByRole('status')).toContainText('Formulário liberado')
		await expect(acoes.getByRole('button', { name: 'Trocar formulário' })).toBeVisible()
		await expect(
			correspondente
				.getByRole('region', { name: 'Etapas' })
				.getByRole('listitem')
				.filter({ hasText: 'Aguardando assinatura' }),
		).toContainText('formulário liberado em')

		await corretor.goto(clienteUrl)
		await corretor.getByRole('tab', { name: 'Financiamento' }).click()
		const financiamento = corretor.getByRole('region', { name: 'Financiamento' })
		const [download] = await Promise.all([
			corretor.waitForEvent('download'),
			financiamento.getByRole('button', { name: 'Baixar formulário para assinar' }).click(),
		])
		expect(download.suggestedFilename()).toBe('formulario-para-assinar.pdf')
	})

	test('10.2 · registra o formulário assinado recebido (C02)', async () => {
		await correspondente.goto(processoUrl)
		const acoes = correspondente.getByRole('region', { name: 'O que fazer agora' })
		await acoes.getByRole('button', { name: 'Registrar assinado recebido' }).click()
		await expect(correspondente.getByRole('status')).toContainText('Assinado recebido registrado')
		await expect(acoes.getByRole('button', { name: 'Registrar envio externo' })).toBeVisible()
		await expect(acoes.getByRole('button', { name: 'Trocar formulário' })).toHaveCount(0)
	})

	test('11 · registra o envio ao banco num diálogo (C02)', async () => {
		await correspondente.goto(processoUrl)
		await correspondente
			.getByRole('region', { name: 'O que fazer agora' })
			.getByRole('button', { name: 'Registrar envio externo' })
			.click()
		const dialogo = correspondente.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await dialogo.getByLabel('Protocolo').fill(PROTOCOLO)
		await expect(dialogo.getByLabel('Data do envio')).not.toHaveValue('')
		await dialogo.getByRole('button', { name: 'Registrar envio' }).click()
		await expect(dialogo).toHaveCount(0)

		await expect(correspondente.getByRole('status')).toContainText(
			`Envio registrado com o protocolo ${PROTOCOLO}`,
		)
		await expect(correspondente.getByRole('heading', { level: 1 })).toContainText(PROTOCOLO)
		await expect(
			correspondente
				.getByRole('region', { name: 'Etapas' })
				.getByRole('listitem')
				.filter({ hasText: 'Documentação enviada' }),
		).toContainText(`protocolo ${PROTOCOLO}`)
	})

	test('12 · avança o processo para "em análise" (C02)', async () => {
		const cabecalho = correspondente.getByRole('banner')
		await expect(cabecalho).toContainText('Enviado')
		await cabecalho.getByRole('button', { name: 'Avançar etapa' }).click()

		await expect(cabecalho).toContainText('Em análise')
		// sem botão bloqueado (task 55): em análise, o avançar some
		await expect(cabecalho.getByRole('button', { name: 'Avançar etapa' })).toHaveCount(0)
		await expect(
			correspondente
				.getByRole('region', { name: 'O que fazer agora' })
				.getByRole('button', { name: 'Registrar conformidade' }),
		).toBeVisible()
	})

	test('13 · registra a conformidade (C05)', async () => {
		await correspondente
			.getByRole('region', { name: 'O que fazer agora' })
			.getByRole('button', { name: 'Registrar conformidade' })
			.click()
		await expect(
			correspondente.getByRole('heading', { level: 1, name: 'Registrar conformidade' }),
		).toBeVisible()

		await expect(correspondente.getByRole('radio', { name: 'Em conformidade', exact: true })).toBeChecked()
		await expect(correspondente.getByRole('textbox', { name: 'Protocolo' })).toHaveValue(PROTOCOLO)
		// um "Registrar conformidade" só, o do formulário (a navbar o repetia até a task 55)
		await expect(correspondente.getByRole('button', { name: 'Registrar conformidade' })).toHaveCount(1)
		await correspondente.getByRole('button', { name: 'Registrar conformidade' }).click()

		await expect(correspondente).toHaveURL(new RegExp(`^${processoUrl}`))
		await expect(correspondente.getByRole('banner')).toContainText('Em conformidade')
	})

	test('14 · corretor registra o contrato assinado (B08)', async () => {
		await corretor.goto(negociacaoUrl)
		await expect(corretor.getByRole('banner')).toContainText('Em conformidade')
		const financiamento = corretor.getByRole('region', { name: 'Financiamento' })
		await financiamento.getByRole('button', { name: 'Registrar contrato assinado' }).click()

		await expect(corretor.getByRole('banner')).toContainText('Contrato assinado')
		await expect(financiamento.getByRole('button', { name: 'Registrar contrato assinado' })).toHaveCount(0)
		// Achado 7 deste percurso: depois do contrato o painel ficava só com "Contrato assinado.", e o
		// corretor perdia correspondente, parcela e o PDF da simulação (decisões da supertask, item 4).
		await expect(financiamento).toContainText(CORRESPONDENTE.nome)
		await expect(financiamento).toContainText('R$ 849,31')
		await expect(financiamento.getByRole('button', { name: 'Ver PDF' })).toBeVisible()
		await expect(
			corretor
				.getByRole('region', { name: 'Etapa comercial' })
				.getByRole('listitem')
				.filter({ hasText: 'Contrato assinado' }),
		).not.toContainText('—')
	})

	test('15 · corretor registra a entrega do imóvel (B08)', async () => {
		await corretor.goto(negociacaoUrl)
		await corretor.getByRole('navigation').getByRole('button', { name: 'Atualizar etapa' }).click()
		const dialogo = corretor.getByRole('dialog', { name: 'Confirmar entrega do imóvel' })
		await expect(dialogo).toContainText(`${CLIENTE.nome} · ${EMPREENDIMENTO} · ${ANDAR}`)
		await dialogo.getByRole('button', { name: 'Confirmar entrega' }).click()
		await expect(dialogo).toHaveCount(0)

		await expect(corretor.getByRole('banner')).toContainText('Imóvel entregue')
		await expect(
			corretor
				.getByRole('region', { name: 'Etapa comercial' })
				.getByRole('listitem')
				.filter({ hasText: 'Imóvel entregue' }),
		).not.toContainText('—')
	})
})

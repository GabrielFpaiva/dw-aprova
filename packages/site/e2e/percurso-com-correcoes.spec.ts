import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import {
	ANDAR,
	anexarNaB09,
	aprovarNaC03,
	CORRESPONDENTE,
	CORRETOR,
	comAviso,
	EMPREENDIMENTO,
	entrar,
	PRIMEIRA_LEVA,
	pdf,
	pelaGaveta,
	SEGUNDA_LEVA,
} from './percurso/comum'

/**
 * Task 50, item 1 (decisão de 12/10: spec à parte, a mesma config do percurso). O caminho de
 * `percurso-da-reuniao.spec.ts` com as duas voltas que ele não tem, contra a API de verdade:
 *
 * - **8a** · o correspondente devolve o documento de identidade com um motivo (C03), o corretor vê o
 *   motivo na B09 e reanexa, e o correspondente aprova o novo; o devolvido não ocupa mais a vaga (#140);
 * - **12a** · inconformidade com a correção do corretor (C05): a conformidade fica travada até o
 *   corretor marcar "Corrigido" na B08, e o correspondente reenvia para análise pela C02.
 *
 * Outro cliente, outro CPF: roda na mesma semente que o percurso da reunião. Os passos que não mudam
 * são os da reunião, mais curtos; os números seguem os de lá, com sufixo, para não renumerar.
 */

const PROTOCOLO = 'PROTO-2026-0002'
const IDENTIDADE = PRIMEIRA_LEVA[0]
const MOTIVO_DA_DEVOLUCAO = 'A foto do documento está cortada; peça uma nova ao cliente.'
const MOTIVO_DA_INCONFORMIDADE = 'O banco pediu o contracheque do mês passado assinado.'

const CLIENTE = {
	nome: 'Bruno Correção',
	cpf: '11144477735',
	telefone: '83999995932',
	email: 'bruno.correcao@example.com',
}

test.describe.configure({ mode: 'serial' })

test.describe('Percurso com correções · devolução e inconformidade', () => {
	let corretor: Page
	let correspondente: Page
	const contextos: BrowserContext[] = []
	let clienteUrl = ''
	let negociacaoUrl = ''
	let processoUrl = ''

	test.beforeAll(async ({ browser }) => {
		for (const contexto of [await browser.newContext(), await browser.newContext()]) contextos.push(contexto)
		const [doCorretor, doCorrespondente] = contextos as [BrowserContext, BrowserContext]
		corretor = await doCorretor.newPage()
		correspondente = await doCorrespondente.newPage()
	})

	test.afterAll(async () => {
		for (const contexto of contextos) await contexto.close()
	})

	test('1–4 · corretor cadastra o cliente, registra interesse e abre a negociação', async () => {
		await entrar(corretor, CORRETOR.email)
		await pelaGaveta(corretor, corretor.getByRole('link', { name: 'Clientes' }))
		await pelaGaveta(corretor, corretor.getByRole('button', { name: 'Novo cliente' }))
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
		clienteUrl = corretor.url()

		await corretor
			.getByRole('region', { name: 'Imóvel de interesse' })
			.getByRole('button', { name: 'Registrar interesse' })
			.click()
		const cartao = corretor.getByRole('article', { name: EMPREENDIMENTO })
		await cartao.getByLabel('Preferência de andar').selectOption('TERREO')
		await cartao.getByRole('button', { name: 'Registrar interesse' }).click()
		await expect(corretor).toHaveURL(clienteUrl)

		await corretor
			.getByRole('region', { name: 'Próximo passo' })
			.getByRole('button', { name: 'Iniciar negociação' })
			.click()
		const doNegocio = corretor.getByRole('article', { name: EMPREENDIMENTO })
		await doNegocio.getByLabel('Preferência de andar').selectOption('TERREO')
		await doNegocio.getByRole('button', { name: 'Iniciar negociação' }).click()
		await expect(corretor).toHaveURL(/\/dwhub\/negociacoes\/[0-9a-f-]{36}$/)
		negociacaoUrl = corretor.url()
		await expect(corretor.getByRole('banner')).toContainText(`${EMPREENDIMENTO} · ${ANDAR}`)
	})

	test('5–6 · declara a renda, anexa a primeira leva e sinaliza a documentação', async () => {
		await corretor.goto(clienteUrl)
		await corretor.getByRole('tab', { name: /^Documentos/ }).click()
		const renda = corretor.getByRole('region', { name: 'Renda do cliente' })
		await renda.getByRole('button', { name: 'Declarar renda' }).click()
		const dialogo = corretor.getByRole('dialog', { name: 'Declarar renda' })
		await dialogo.getByLabel('Tipo de renda').selectOption('Formal')
		await dialogo.getByRole('button', { name: 'Salvar renda' }).click()
		await expect(renda).toContainText('Formal')

		for (const [i, tipo] of PRIMEIRA_LEVA.entries()) {
			const linha = corretor
				.locator('.dwhub-linha-documento', { hasText: tipo })
				.filter({ has: corretor.getByRole('button', { name: 'Anexar' }) })
				.first()
			await linha.getByRole('button', { name: 'Anexar' }).click()
			const modal = corretor.getByRole('dialog', { name: 'Anexar novo documento' })
			await modal
				.locator('input[type="file"]')
				.setInputFiles({ ...pdf('documento.pdf'), name: `correcao-${i + 1}.pdf` })
			await modal.getByRole('button', { name: 'Anexar ao processo' }).click()
			await expect(modal).toHaveCount(0)
		}
		await expect(corretor.locator('.dwhub-linha-documento', { hasText: 'Em revisão' })).toHaveCount(4)

		await corretor.getByRole('tab', { name: 'Resumo' }).click()
		const proximo = corretor.getByRole('region', { name: 'Próximo passo' })
		await proximo.getByRole('button', { name: 'Documentação anexada' }).click()
		await expect(proximo).toContainText(`${CORRESPONDENTE.nome} está cuidando do financiamento.`)
	})

	test('7 · correspondente abre o processo (C02)', async () => {
		await entrar(correspondente, CORRESPONDENTE.email)
		await pelaGaveta(correspondente, correspondente.getByRole('link', { name: 'Financiamentos' }))
		await correspondente.getByRole('link', { name: CLIENTE.nome, exact: true }).click()
		await expect(correspondente).toHaveURL(/\/dwhub\/financiamentos\/[0-9a-f-]{36}$/)
		processoUrl = correspondente.url()
	})

	test('8a · devolve o documento de identidade com o motivo (C03)', async () => {
		await correspondente.getByRole('tab', { name: /^Documentos/ }).click()
		await correspondente
			.getByRole('region', { name: 'Documentos' })
			.getByRole('link', { name: IDENTIDADE, exact: true })
			.click()
		await expect(correspondente.getByRole('heading', { level: 1, name: IDENTIDADE })).toBeVisible()

		const decisao = correspondente.getByRole('region', { name: 'Decisão' })
		const solicitar = decisao.getByRole('button', { name: 'Solicitar correção' })
		// sem motivo, não devolve
		await expect(solicitar).toBeDisabled()
		await decisao.getByLabel('Motivo da correção (vira tarefa para o corretor)').fill(MOTIVO_DA_DEVOLUCAO)
		await solicitar.click()

		await expect(correspondente).toHaveURL(/aba=DOCUMENTOS/)
		await expect(correspondente.getByText(`Documento devolvido ao corretor: ${IDENTIDADE}.`)).toBeVisible()
	})

	test('8a · o corretor vê o motivo na B09 e reanexa; o correspondente é avisado', async () => {
		await corretor.goto(clienteUrl)
		await corretor.getByRole('tab', { name: /^Documentos/ }).click()
		const devolvida = corretor.locator('.dwhub-linha-documento', { hasText: IDENTIDADE })
		await expect(devolvida).toContainText('Corrigir')
		await expect(devolvida).toContainText(`Devolvido: ${MOTIVO_DA_DEVOLUCAO}`)

		await devolvida.getByRole('button', { name: 'Anexar' }).click()
		const modal = corretor.getByRole('dialog', { name: 'Anexar novo documento' })
		await modal
			.locator('input[type="file"]')
			.setInputFiles({ ...pdf('documento.pdf'), name: 'identidade-nova.pdf' })
		await comAviso(corretor, `${IDENTIDADE} anexado. O correspondente foi avisado.`, () =>
			modal.getByRole('button', { name: 'Anexar ao processo' }).click(),
		)
		await expect(modal).toHaveCount(0)
		await expect(corretor.locator('.dwhub-linha-documento', { hasText: IDENTIDADE })).toContainText(
			'Em revisão',
		)
	})

	test('8 · o correspondente aprova o novo e os outros três; o devolvido não ocupa a vaga (C03)', async () => {
		await correspondente.goto(`${processoUrl}?aba=DOCUMENTOS`)
		const lista = correspondente.getByRole('region', { name: 'Documentos' }).getByRole('listitem')
		// a C02 lista os que valem de cada tipo: o novo toma a vaga do devolvido, que sai da lista (#140)
		await expect(lista).toHaveCount(PRIMEIRA_LEVA.length)
		await expect(lista.filter({ hasText: IDENTIDADE })).toHaveCount(1)
		await expect(lista.filter({ hasText: IDENTIDADE })).toContainText('Em revisão')
		await expect(lista.filter({ hasText: 'Correção' })).toHaveCount(0)

		for (const tipo of PRIMEIRA_LEVA) {
			await correspondente.getByRole('tab', { name: /^Documentos/ }).click()
			await lista
				.filter({ has: correspondente.getByRole('link', { name: tipo, exact: true }) })
				.filter({ hasNotText: 'Aprovado' })
				.first()
				.getByRole('link')
				.click()
			await expect(correspondente.getByRole('heading', { level: 1, name: tipo })).toBeVisible()
			await correspondente
				.getByRole('region', { name: 'Decisão' })
				.getByRole('button', { name: 'Aprovar documento' })
				.click()
			await expect(correspondente).toHaveURL(/aba=DOCUMENTOS/)
		}

		await expect(lista.filter({ hasText: 'Aprovado' })).toHaveCount(PRIMEIRA_LEVA.length)
		// com a vaga cheia pelo novo, a análise de crédito é o que vem (task 65)
		await correspondente.getByRole('tab', { name: 'Etapas' }).click()
		await expect(
			correspondente
				.getByRole('region', { name: 'O que fazer agora' })
				.getByRole('button', { name: 'Registrar análise de crédito' }),
		).toBeVisible()
	})

	test('8b–12 · crédito, simulação, aceite, formulário, segunda leva, envio e em análise', async () => {
		const agora = correspondente.getByRole('region', { name: 'O que fazer agora' })
		await agora.getByRole('button', { name: 'Registrar análise de crédito' }).click()
		const credito = correspondente.getByRole('dialog', { name: 'Registrar análise de crédito' })
		await credito.getByLabel('Resultado').selectOption('APROVADO_30')
		await credito.getByRole('button', { name: 'Registrar análise' }).click()
		await expect(credito).toHaveCount(0)

		await agora.getByRole('button', { name: 'Cadastrar nova simulação' }).click()
		await correspondente
			.getByRole('region', { name: 'Anexar PDF da simulação' })
			.locator('input[type="file"]')
			.setInputFiles(pdf('simulacao.pdf'))
		await expect(correspondente.getByRole('textbox', { name: '1ª prestação' })).toHaveValue('R$ 849,31')
		await correspondente.getByRole('button', { name: 'Salvar simulação' }).last().click()
		await expect(correspondente).toHaveURL(processoUrl)

		await corretor.goto(clienteUrl)
		await corretor.getByRole('tab', { name: 'Financiamento' }).click()
		const financiamento = corretor.getByRole('region', { name: 'Financiamento' })
		await financiamento.getByRole('button', { name: 'Cliente aceitou a simulação' }).click()
		await expect(financiamento).toContainText('Aguardando assinatura')

		await correspondente.goto(processoUrl)
		const [seletor] = await Promise.all([
			correspondente.waitForEvent('filechooser'),
			agora.getByRole('button', { name: 'Liberar formulário' }).click(),
		])
		await comAviso(
			correspondente,
			'Formulário liberado. O corretor foi avisado para baixar e levar ao cliente.',
			() => seletor.setFiles(pdf('documento.pdf')),
		)
		await comAviso(correspondente, 'Assinado recebido registrado. O envio ao banco está liberado.', () =>
			agora.getByRole('button', { name: 'Registrar assinado recebido' }).click(),
		)

		// task 105: a segunda leva, anexada pelo corretor e aprovada pelo correspondente, antes do envio
		await corretor.goto(clienteUrl)
		await corretor.getByRole('tab', { name: /^Documentos/ }).click()
		await anexarNaB09(corretor, SEGUNDA_LEVA, 'segunda-leva')
		await correspondente.goto(processoUrl)
		await aprovarNaC03(correspondente, SEGUNDA_LEVA)
		await correspondente.goto(processoUrl)

		await agora.getByRole('button', { name: 'Registrar envio externo' }).click()
		const envio = correspondente.getByRole('dialog', { name: 'Registrar envio ao banco' })
		await envio.getByLabel('Protocolo').fill(PROTOCOLO)
		await envio.getByRole('button', { name: 'Registrar envio' }).click()
		await expect(envio).toHaveCount(0)

		const cabecalho = correspondente.getByRole('banner')
		await cabecalho.getByRole('button', { name: 'Avançar etapa' }).click()
		await expect(cabecalho).toContainText('Em análise')
	})

	test('12a · inconformidade com a correção do corretor: a conformidade fica travada (C05 → C02)', async () => {
		await correspondente
			.getByRole('region', { name: 'O que fazer agora' })
			.getByRole('button', { name: 'Pedir correção ao corretor' })
			.click()
		await expect(
			correspondente.getByRole('heading', { level: 1, name: 'Registrar conformidade' }),
		).toBeVisible()
		await expect(correspondente.getByRole('radio', { name: 'Não está em conformidade' })).toBeChecked()
		await expect(
			correspondente.getByRole('checkbox', { name: 'A correção é do corretor (vira pendência dele)' }),
		).toBeChecked()
		await correspondente
			.getByRole('textbox', { name: 'O que não está em conformidade' })
			.fill(MOTIVO_DA_INCONFORMIDADE)
		await correspondente.getByRole('button', { name: 'Registrar conformidade' }).click()

		await expect(correspondente).toHaveURL(new RegExp(`^${processoUrl}`))
		await expect(
			correspondente.getByText('Inconformidade registrada: a correção foi pedida ao corretor.'),
		).toBeVisible()
		await expect(
			correspondente.getByText(
				'A correção pedida ao corretor ainda está em aberto: registre a conformidade depois que ele marcar "Corrigido".',
			),
		).toBeVisible()

		// a C05 aberta à mão: a conformidade vem travada, com o mesmo motivo
		await correspondente.goto(`${processoUrl}/retorno`)
		await expect(correspondente.getByRole('radio', { name: 'Em conformidade', exact: true })).toBeDisabled()
	})

	test('12a · o corretor marca "Corrigido" na B08, e o processo volta ao correspondente', async () => {
		await corretor.goto(negociacaoUrl)
		const pendencia = corretor.getByRole('region', { name: 'Não está em conformidade' })
		await expect(pendencia).toContainText(MOTIVO_DA_INCONFORMIDADE)
		await pendencia.getByRole('button', { name: 'Corrigido' }).click()

		await expect(corretor.getByText('Correção registrada: o processo volta ao correspondente.')).toBeVisible()
		await expect(corretor.getByRole('region', { name: 'Não está em conformidade' })).toHaveCount(0)
	})

	test('12a · o correspondente reenvia para análise (C02)', async () => {
		await correspondente.goto(processoUrl)
		const cabecalho = correspondente.getByRole('banner')
		await cabecalho.getByRole('button', { name: 'Reenviar para análise' }).click()

		await expect(cabecalho).toContainText('Em análise')
		await expect(cabecalho.getByRole('button', { name: 'Reenviar para análise' })).toHaveCount(0)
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
		await expect(correspondente.getByRole('radio', { name: 'Em conformidade', exact: true })).toBeChecked()
		await correspondente.getByRole('button', { name: 'Registrar conformidade' }).click()

		await expect(correspondente).toHaveURL(new RegExp(`^${processoUrl}`))
		await expect(correspondente.getByRole('banner')).toContainText('Em conformidade')
	})
})

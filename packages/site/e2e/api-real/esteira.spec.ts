import { expect, test } from '@playwright/test'
import { CORRETOR } from '../percurso/comum'
import { cadastrarCliente, dataEm, entrar, registrarInteresse } from './comum'

/**
 * Tasks 130.1 e 130.2 · A esteira da Gerente contra a API de verdade: o que o corretor faz move o cartão, e a Gerente
 * envia o lead pelo celular. O resto da tela está em `e2e/esteira-do-gerente.spec.ts`. Avulso: `TESTES=esteira bun run test:api-real`.
 */
const GERENTE = 'gerente.percurso@dwaprova.dev'

test('agendar a visita leva o cartão de Corretor para Visita', async ({ browser }) => {
	const cliente = { nome: 'Vera Esteira', cpf: '39053344705', telefone: '83988880011' }
	const marcos = await entrar(browser, CORRETOR.email)
	await cadastrarCliente(marcos, cliente)
	await registrarInteresse(marcos)

	const gerente = await entrar(browser, GERENTE)
	await gerente.goto('/dwhub/leads')
	const cartaoEm = (coluna: string) =>
		gerente
			.getByRole('region', { name: coluna, exact: true })
			.getByRole('listitem')
			.filter({ hasText: cliente.nome })
	await expect(cartaoEm('Corretor')).toHaveCount(1)
	await expect(cartaoEm('Visita')).toHaveCount(0)

	await marcos.goto('/dwhub/interesses')
	const linha = marcos.locator('.dwhub-linha-interesse', { hasText: cliente.nome })
	await linha.getByRole('button', { name: 'Registrar contato' }).click()
	await linha.getByRole('button', { name: 'Agendar visita' }).click()
	const agendar = marcos.getByRole('dialog', { name: 'Agendar visita' })
	await agendar.getByLabel('Data', { exact: true }).fill(dataEm(1))
	await agendar.getByLabel('Hora', { exact: true }).fill('10:00')
	await agendar.getByLabel('Ponto de encontro').fill('Stand de vendas do Jardim')
	await agendar.getByRole('button', { name: 'Agendar e avisar cliente' }).click()
	await expect(agendar).toHaveCount(0)

	// sem recarregar: a releitura de 30 s traz a mudança
	await expect(cartaoEm('Visita')).toHaveCount(1, { timeout: 45_000 })
	await expect(cartaoEm('Visita')).toContainText('10h')
	await expect(cartaoEm('Corretor')).toHaveCount(0)
})

test('a 390 px, a Gerente envia o lead novo, que sai da Triagem e espera o aceite em Corretor', async ({
	browser,
}) => {
	const nome = 'Tereza Triagem'
	const gerente = await entrar(browser, GERENTE)
	await gerente.setViewportSize({ width: 390, height: 844 })
	await gerente.goto('/dwhub/leads')
	const cartaoEm = (coluna: string) =>
		gerente.getByRole('region', { name: coluna, exact: true }).getByRole('listitem').filter({ hasText: nome })
	const etapa = (coluna: string) =>
		gerente
			.getByRole('navigation', { name: 'Etapa à vista' })
			.getByRole('button', { name: new RegExp(`^${coluna} \\d+$`) })

	// cadastrado pela Gerente, o lead nasce sem responsável
	await gerente.getByRole('button', { name: 'Novo lead' }).click()
	const novo = gerente.getByRole('dialog', { name: 'Novo lead' })
	await novo.getByLabel('Nome completo').fill(nome)
	await novo.getByLabel('Telefone (WhatsApp)').pressSequentially('83988880012')
	await novo.getByRole('button', { name: 'Cadastrar lead' }).click()
	await expect(novo).toHaveCount(0)
	await expect(cartaoEm('Triagem')).toBeVisible()
	const naTriagem = Number((await etapa('Triagem').innerText()).split(' ')[1])

	await gerente.getByRole('button', { name: `Enviar ao corretor o lead ${nome}` }).click()
	const envio = gerente.getByRole('dialog', { name: 'Enviar lead' })
	await envio.getByText(`${CORRETOR.nome} · ${CORRETOR.email}`).click()
	await envio.getByRole('button', { name: 'Enviar lead' }).click()

	await expect(
		gerente.getByText(`Lead enviado a ${CORRETOR.nome}. Ele tem 5 minutos para aceitar.`),
	).toBeVisible()
	await expect(envio).toHaveCount(0)
	await expect(cartaoEm('Triagem')).toHaveCount(0)
	await expect(etapa('Triagem')).toHaveText(`Triagem ${naTriagem - 1}`)
	await expect(etapa('Triagem')).toHaveAttribute('aria-current', 'true')

	await etapa('Corretor').click()
	await expect(cartaoEm('Corretor')).toBeVisible()
	await expect(cartaoEm('Corretor')).toContainText('Espera o aceite')
})

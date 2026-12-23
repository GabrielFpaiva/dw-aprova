import { expect, test } from '@playwright/test'
import { CORRETOR } from '../percurso/comum'
import { cadastrarCliente, dataEm, entrar, registrarInteresse } from './comum'

/**
 * Task 130.1 · A esteira da Gerente contra a API de verdade: o que o corretor faz move o cartão. O resto da tela está em
 * `e2e/esteira-do-gerente.spec.ts`. Avulso: `TESTES=esteira bun run test:api-real`.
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

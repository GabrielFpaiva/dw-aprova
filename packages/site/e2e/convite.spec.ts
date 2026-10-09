import { expect, test } from '@playwright/test'

/**
 * Tela 04 — Convite (criar senha + ativar 2FA). Task 14.
 *
 * `POST /equipe/convites/:token/aceitar` é a nossa própria API (`packages/api`) — mockar a
 * resposta HTTP é direto, como a task sugeriu. Testado com o token da URL sem `?email=`, o
 * que faz o passo 1 cair no estado "conta criada, sem sessão automática" em vez de tentar
 * abrir sessão no Supabase — evita depender de um mock de login para chegar ao passo 2 (QR
 * do 2FA), que por isso fica fora desta suíte (ver `login.spec.ts` para onde o login é
 * mockado, e a nota lá sobre até onde isso foi considerado razoável).
 */

const TOKEN = 'token-convite-e2e-123'

test.describe('Tela 04 · Convite', () => {
	test('renderiza o formulário de criar senha com o nome da query string', async ({ page }) => {
		await page.goto(`/dwhub/convite/${TOKEN}?nome=Marina`)

		await expect(page.getByRole('heading', { name: 'Bem-vindo(a), Marina' })).toBeVisible()
		await expect(page.getByLabel('Nova senha')).toBeVisible()
		await expect(page.getByLabel('Confirmar senha')).toBeVisible()
		await expect(page.getByRole('button', { name: /Criar acesso/ })).toBeVisible()
	})

	test('sem nome na query string usa o título genérico', async ({ page }) => {
		await page.goto(`/dwhub/convite/${TOKEN}`)
		await expect(page.getByRole('heading', { name: 'Crie sua senha' })).toBeVisible()
	})

	test('valida senha curta no client, sem chamar a API', async ({ page }) => {
		let chamouApi = false
		await page.route('**/equipe/convites/**', async route => {
			chamouApi = true
			await route.abort()
		})

		await page.goto(`/dwhub/convite/${TOKEN}`)
		await page.getByLabel('WhatsApp').fill('83988887777')
		await page.getByLabel('Nova senha').fill('curta1')
		await page.getByLabel('Confirmar senha').fill('curta1')
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		await expect(page.getByText('A senha precisa ter pelo menos 12 caracteres.')).toBeVisible()
		expect(chamouApi).toBe(false)
	})

	/**
	 * A API aceita de 12 a 72 caracteres (o limite do bcrypt no Auth). Acima de 72 ela devolvia
	 * ENTRADA_INVALIDA, e a tela dizia "pelo menos 12" a quem tinha digitado 80.
	 */
	test('valida senha longa demais no client, sem chamar a API', async ({ page }) => {
		let chamouApi = false
		await page.route('**/equipe/convites/**', async route => {
			chamouApi = true
			await route.abort()
		})
		const longa = 'a'.repeat(73)

		await page.goto(`/dwhub/convite/${TOKEN}`)
		await page.getByLabel('WhatsApp').fill('83988887777')
		await page.getByLabel('Nova senha').fill(longa)
		await page.getByLabel('Confirmar senha').fill(longa)
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		await expect(page.getByText('A senha pode ter no máximo 72 caracteres.')).toBeVisible()
		expect(chamouApi).toBe(false)
	})

	/** Task 40: o teto do Auth é de 72 bytes. 72 caracteres com um acento são 73 bytes. */
	test('senha de 72 caracteres com acento não cabe, e a tela explica sem chamar a API', async ({ page }) => {
		let chamouApi = false
		await page.route('**/equipe/convites/**', async route => {
			chamouApi = true
			await route.abort()
		})
		const comAcento = `${'a'.repeat(71)}ç`

		await page.goto(`/dwhub/convite/${TOKEN}`)
		await page.getByLabel('WhatsApp').fill('83988887777')
		await page.getByLabel('Nova senha').fill(comAcento)
		await page.getByLabel('Confirmar senha').fill(comAcento)
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		await expect(
			page.getByText('A senha passou do tamanho máximo. Letras com acento e emojis ocupam mais espaço'),
		).toBeVisible()
		expect(chamouApi).toBe(false)
	})

	test('valida senhas diferentes no client, sem chamar a API', async ({ page }) => {
		let chamouApi = false
		await page.route('**/equipe/convites/**', async route => {
			chamouApi = true
			await route.abort()
		})

		await page.goto(`/dwhub/convite/${TOKEN}`)
		await page.getByLabel('WhatsApp').fill('83988887777')
		await page.getByLabel('Nova senha').fill('senha-valida-123')
		await page.getByLabel('Confirmar senha').fill('senha-diferente-123')
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		await expect(page.getByText('As senhas digitadas são diferentes.')).toBeVisible()
		expect(chamouApi).toBe(false)
	})

	test('aceite com sucesso, sem e-mail na URL, orienta a fazer login manual', async ({ page }) => {
		await page.route(`**/equipe/convites/${TOKEN}/aceitar`, async route => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ usuarioId: 'usuario-e2e', papel: 'CORRETOR' }),
			})
		})

		await page.goto(`/dwhub/convite/${TOKEN}`)
		await page.getByLabel('WhatsApp').fill('83988887777')
		await page.getByLabel('Nova senha').fill('senha-valida-123')
		await page.getByLabel('Confirmar senha').fill('senha-valida-123')
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		await expect(page.getByText('Sua conta foi criada com sucesso.')).toBeVisible()
		await expect(page.getByRole('link', { name: 'Ir para o login' })).toHaveAttribute('href', '/dwhub/login')
	})

	test.describe('erros conhecidos de aceitar convite', () => {
		const casos: Array<{ codigo: string; mensagem: string }> = [
			{ codigo: 'CONVITE_EXPIRADO', mensagem: 'Este convite expirou.' },
			{ codigo: 'CONVITE_JA_UTILIZADO', mensagem: 'Este convite já foi utilizado.' },
			{ codigo: 'CONVITE_NAO_ENCONTRADO', mensagem: 'Este convite não existe' },
			{ codigo: 'EMAIL_JA_CADASTRADO', mensagem: 'Já existe uma conta com este e-mail.' },
		]

		for (const caso of casos) {
			test(`${caso.codigo} mostra a mensagem correta`, async ({ page }) => {
				await page.route(`**/equipe/convites/${TOKEN}/aceitar`, async route => {
					await route.fulfill({
						status: 400,
						contentType: 'application/json',
						body: JSON.stringify({ error: caso.codigo }),
					})
				})

				await page.goto(`/dwhub/convite/${TOKEN}`)
				await page.getByLabel('WhatsApp').fill('83988887777')
				await page.getByLabel('Nova senha').fill('senha-valida-123')
				await page.getByLabel('Confirmar senha').fill('senha-valida-123')
				await page.getByRole('button', { name: /Criar acesso/ }).click()

				await expect(page.getByText(caso.mensagem)).toBeVisible()
			})
		}
	})

	test('falha de rede mostra mensagem de conexão', async ({ page }) => {
		await page.route(`**/equipe/convites/${TOKEN}/aceitar`, async route => {
			await route.abort('connectionfailed')
		})

		await page.goto(`/dwhub/convite/${TOKEN}`)
		await page.getByLabel('WhatsApp').fill('83988887777')
		await page.getByLabel('Nova senha').fill('senha-valida-123')
		await page.getByLabel('Confirmar senha').fill('senha-valida-123')
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		await expect(page.getByText('Não foi possível conectar ao servidor.')).toBeVisible()
	})

	/** Task 92 (reunião de 08/10): todo papel informa o WhatsApp; CRECI e CPF, só o corretor. */
	test('quem não é corretor informa só o WhatsApp, e sem ele (ou sem o DDD) a API não é chamada', async ({
		page,
	}) => {
		let chamou = false
		let corpo: unknown = null
		await page.route(`**/equipe/convites/${TOKEN}/aceitar`, async route => {
			chamou = true
			corpo = route.request().postDataJSON()
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ usuarioId: 'usuario-e2e', papel: 'GERENTE' }),
			})
		})

		await page.goto(`/dwhub/convite/${TOKEN}?papel=GERENTE`)
		await expect(page.getByLabel('CRECI')).toHaveCount(0)
		await expect(page.getByLabel('CPF')).toHaveCount(0)
		await page.getByLabel('Nova senha').fill('senha-valida-123')
		await page.getByLabel('Confirmar senha').fill('senha-valida-123')
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		// vazio, o `required` do navegador segura o envio e põe o foco no campo (review da #221)
		const campo = page.getByLabel('WhatsApp')
		await expect(campo).toBeFocused()
		expect(await campo.evaluate(el => (el as HTMLInputElement).validity.valueMissing)).toBe(true)
		expect(chamou).toBe(false)

		// sem o DDD, quem segura é a tela, com a mensagem dela
		await campo.fill('88887777')
		await page.getByRole('button', { name: /Criar acesso/ }).click()
		await expect(page.getByText('Informe o seu WhatsApp com DDD.')).toBeVisible()
		expect(chamou).toBe(false)

		await page.getByLabel('WhatsApp').fill('83988887777')
		await page.getByRole('button', { name: /Criar acesso/ }).click()

		await expect(page.getByText('Sua conta foi criada com sucesso.')).toBeVisible()
		expect(corpo).toMatchObject({ whatsapp: '83988887777' })
		expect(corpo).not.toHaveProperty('creci')
	})
})

import { expect, type Page, type Route, test } from '@playwright/test'
import { mockLoginComSucesso } from './helpers/supabase-mock'

/**
 * Cadastro e edição de empreendimento e unidade (task 06 do Hub).
 *
 * `packages/api` não roda neste ambiente: a API é uma falsa com estado, montada em `page.route`,
 * que responde o que os usecases de `estoque` responderiam — inclusive o 409 de unidade duplicada.
 * O ViaCEP e o storage também são interceptados: nenhum teste sai para a rede.
 */

const API = 'http://localhost:3101'
const STORAGE = 'https://storage.e2e'

const PERFIL = {
	GERENTE: { id: 'gerente-e2e', nome: 'Ana Lima', papel: 'GERENTE' },
	CORRETOR: { id: 'corretor-e2e', nome: 'Caio Rocha', papel: 'CORRETOR' },
} as const

interface Empreendimento {
	id: string
	nome: string
	endereco: Record<string, string>
	descricao: string
	caracteristicas: string[]
	galeria: string[]
	publicado: boolean
	/** O valor do prédio (task 93). */
	valor?: string | null
	/** O que o atendimento do Instagram informa (Duda, D-17). */
	parcelaAPartirDe?: string | null
	quartos?: string | null
	metragem?: string | null
	entrega?: string | null
}

interface Unidade {
	id: string
	empreendimentoId: string
	bloco: string
	numero: string
	andar: number
	planta: string
	quartos: number
	metragem: number
	valor: string
	estado: 'DISPONIVEL' | 'EM_NEGOCIACAO' | 'BLOQUEADA'
}

/** O que a API falsa guardou e o que recebeu, para o teste conferir o corpo exato. */
class ApiFalsa {
	empreendimentos: Empreendimento[] = []
	unidades: Unidade[] = []
	recebidos: { metodo: string; caminho: string; corpo: unknown }[] = []
	/** O limite da G05, em MB, que o `IniciarEnvioDaGaleria` confere. */
	limiteMb = 10
	/** O tamanho declarado de cada chave assinada, para achar qual arquivo virou qual chave. */
	tamanhoDaChave = new Map<string, number>()
	/** Atraso do PUT ao storage para arquivos acima deste tamanho (simula imagem grande). */
	envioLentoAcimaDe = Number.POSITIVE_INFINITY
	/** Atraso da resposta do ViaCEP, em ms. */
	atrasoDoViaCep = 0
	/** A unidade entra em negociação por outra aba no instante do bloqueio: o 409 do `BloquearUnidade`. */
	bloqueioChegaTarde = false
	/** Atraso da releitura da A10 depois de uma escrita, em ms (o diálogo espera por ela). */
	atrasoDaReleituraDaA10 = 0
	escreveu = false
	private n = 0

	novoId() {
		this.n += 1
		return `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`
	}

	corpos(metodo: string, caminho: string | RegExp) {
		return this.recebidos
			.filter(
				r =>
					r.metodo === metodo &&
					(typeof caminho === 'string' ? r.caminho === caminho : caminho.test(r.caminho)),
			)
			.map(r => r.corpo)
	}
}

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
}

function responder(route: Route, status: number, corpo: unknown) {
	return route.fulfill({
		status,
		headers: CORS,
		contentType: 'application/json',
		body: JSON.stringify(corpo),
	})
}

/** A leitura da A10 (`UnidadesDoEmpreendimento`): o empreendimento, a contagem e as linhas. */
function unidadesDoEmpreendimento(api: ApiFalsa, e: Empreendimento) {
	const unidades = api.unidades.filter(u => u.empreendimentoId === e.id)
	return {
		empreendimento: { id: e.id, nome: e.nome, publicado: e.publicado },
		contagem: {
			TODAS: unidades.length,
			DISPONIVEL: unidades.filter(u => u.estado === 'DISPONIVEL').length,
			EM_NEGOCIACAO: unidades.filter(u => u.estado === 'EM_NEGOCIACAO').length,
			RESERVADA: 0,
			VENDIDA: 0,
			BLOQUEADA: unidades.filter(u => u.estado === 'BLOQUEADA').length,
		},
		unidades: unidades.map(u => ({
			id: u.id,
			bloco: u.bloco,
			numero: u.numero,
			andar: u.andar,
			quartos: u.quartos,
			metragem: String(u.metragem),
			valor: u.valor,
			estado: u.estado,
			// A regra da `DrizzleLeiturasDoHub`: só a disponível bloqueia (anexo B, item 39).
			acao: u.estado === 'BLOQUEADA' ? 'LIBERAR' : u.estado === 'DISPONIVEL' ? 'BLOQUEAR' : null,
		})),
	}
}

async function montarApi(page: Page, perfil: (typeof PERFIL)[keyof typeof PERFIL]): Promise<ApiFalsa> {
	const api = new ApiFalsa()

	await page.route(`${API}/**`, async route => {
		const req = route.request()
		const metodo = req.method()
		if (metodo === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
		const caminho = new URL(req.url()).pathname
		const corpo = req.postData() ? JSON.parse(req.postData() as string) : undefined
		api.recebidos.push({ metodo, caminho, corpo })

		if (caminho === '/equipe/me') return responder(route, 200, perfil)
		if (caminho === '/hub/dono/visao-geral')
			return responder(route, 200, { equipe: {}, liberacoes: [], desistencias: [], pedidosDoTitular: [] })

		if (caminho === '/hub/admin/imoveis')
			return responder(route, 200, {
				indicadores: {
					unidades: api.unidades.length,
					disponiveis: api.unidades.length,
					emNegociacao: 0,
					reservadas: 0,
					vendidasNoMes: 0,
					vendidasNoTotal: 0,
				},
				empreendimentos: api.empreendimentos.map(e => ({
					id: e.id,
					nome: e.nome,
					unidades: api.unidades.filter(u => u.empreendimentoId === e.id).length,
					disponiveis: 0,
					emNegociacao: 0,
					reservadas: 0,
					vendidas: 0,
					bloqueadas: 0,
					publicado: e.publicado,
					valor: e.valor ?? null,
					capa: null,
				})),
				bloqueadas: [],
			})

		const a10 = /^\/hub\/admin\/imoveis\/([^/]+)$/.exec(caminho)
		if (a10) {
			const e = api.empreendimentos.find(x => x.id === a10[1])
			if (api.escreveu && api.atrasoDaReleituraDaA10)
				await new Promise(r => setTimeout(r, api.atrasoDaReleituraDaA10))
			return e ? responder(route, 200, unidadesDoEmpreendimento(api, e)) : responder(route, 404, {})
		}

		if (caminho === '/empreendimentos/galeria' && metodo === 'POST') {
			if (corpo.tamanhoBytes > api.limiteMb * 1024 * 1024)
				return responder(route, 422, { error: 'ARQUIVO_ACIMA_DO_LIMITE', limiteMb: String(api.limiteMb) })
			const ext = corpo.contentType === 'image/png' ? 'png' : 'jpg'
			// Task 74: a foto nova vai para o bucket público `empreendimentos`, com a chave `fotos/…`.
			const chave = `fotos/${api.novoId()}.${ext}`
			api.tamanhoDaChave.set(chave, corpo.tamanhoBytes)
			return responder(route, 201, {
				chave,
				uploadUrl: `${STORAGE}/upload/${chave}?token=e2e`,
				expiresAt: new Date(),
			})
		}

		if (caminho === '/empreendimentos' && metodo === 'POST') {
			const id = api.novoId()
			api.empreendimentos.push({ id, ...corpo, publicado: false })
			return responder(route, 201, { id })
		}

		const umEmpreendimento = /^\/empreendimentos(?:-admin)?\/([^/]+)$/.exec(caminho)
		if (umEmpreendimento) {
			const e = api.empreendimentos.find(x => x.id === umEmpreendimento[1])
			if (!e) return responder(route, 404, { error: 'EMPREENDIMENTO_NAO_ENCONTRADO' })
			if (metodo === 'PUT') {
				Object.assign(e, corpo)
				return responder(route, 200, { empreendimento: e })
			}
			return responder(route, 200, {
				empreendimento: {
					...e,
					// Leitura dupla (task 74): a foto nova pela URL pública, a antiga assinada.
					galeria: e.galeria.map(chave =>
						chave.startsWith('fotos/')
							? `${STORAGE}/public/empreendimentos/${chave}`
							: `${STORAGE}/assinada/${chave}?token=1h`,
					),
					galeriaChaves: e.galeria,
				},
			})
		}

		const publicacao = /^\/empreendimentos\/([^/]+)\/publicacao$/.exec(caminho)
		if (publicacao && metodo === 'PATCH') {
			const e = api.empreendimentos.find(x => x.id === publicacao[1])
			if (!e) return responder(route, 404, { error: 'EMPREENDIMENTO_NAO_ENCONTRADO' })
			e.publicado = corpo.publicado
			return responder(route, 200, { publicado: e.publicado })
		}

		const listaDeUnidades = /^\/empreendimentos-admin\/([^/]+)\/unidades$/.exec(caminho)
		if (listaDeUnidades)
			return responder(route, 200, {
				unidades: api.unidades.filter(u => u.empreendimentoId === listaDeUnidades[1]),
			})

		const bloqueio = /^\/unidades\/([^/]+)\/bloqueio$/.exec(caminho)
		if (bloqueio && metodo === 'PATCH') {
			const u = api.unidades.find(x => x.id === bloqueio[1])
			if (!u) return responder(route, 404, { error: 'UNIDADE_NAO_ENCONTRADA' })
			api.escreveu = true
			if (api.bloqueioChegaTarde) u.estado = 'EM_NEGOCIACAO'
			if (u.estado !== 'DISPONIVEL') return responder(route, 409, { error: 'TRANSICAO_DE_UNIDADE_INVALIDA' })
			if (!corpo?.motivo?.trim()) return responder(route, 422, { error: 'MOTIVO_DE_BLOQUEIO_OBRIGATORIO' })
			u.estado = 'BLOQUEADA'
			return responder(route, 200, { unidade: u })
		}

		if (caminho === '/unidades' && metodo === 'POST') {
			// As mesmas duas recusas do `CriarUnidade`: formato (zod) e bloco + número repetidos.
			if (typeof corpo.valor !== 'string' || !/^\d{1,10}(\.\d{1,2})?$/.test(corpo.valor))
				return responder(route, 400, { error: 'ENTRADA_INVALIDA' })
			const repetida = api.unidades.some(
				u =>
					u.empreendimentoId === corpo.empreendimentoId &&
					u.bloco === corpo.bloco &&
					u.numero === corpo.numero,
			)
			if (repetida) return responder(route, 409, { error: 'UNIDADE_DUPLICADA' })
			const unidade = { id: api.novoId(), ...corpo, estado: 'DISPONIVEL' }
			api.unidades.push(unidade)
			return responder(route, 201, { unidade })
		}

		return responder(route, 404, { error: 'ROTA_FALSA_INEXISTENTE' })
	})

	// O PUT do navegador direto ao storage, com a URL que a API assinou.
	await page.route(`${STORAGE}/upload/**`, async route => {
		if ((route.request().postDataBuffer()?.length ?? 0) > api.envioLentoAcimaDe)
			await new Promise(r => setTimeout(r, 1500))
		return route.fulfill({ status: 200, headers: CORS, body: '{}' })
	})
	await page.route('https://viacep.com.br/**', async route => {
		if (api.atrasoDoViaCep) await new Promise(r => setTimeout(r, api.atrasoDoViaCep))
		return responder(route, 200, {
			cep: '58038-000',
			logradouro: 'Avenida Cabo Branco',
			bairro: 'Cabo Branco',
			localidade: 'João Pessoa',
			uf: 'PB',
		})
	})
	return api
}

async function entrar(page: Page, perfil: (typeof PERFIL)[keyof typeof PERFIL]) {
	await mockLoginComSucesso(page, { comFatorMfaVerificado: false })
	const api = await montarApi(page, perfil)
	await page.goto('/dwhub/login')
	await page.getByLabel('E-mail').fill('ana.lima@dwaprova.com.br')
	await page.getByLabel('Senha').fill('senha-correta-123')
	await page.getByRole('button', { name: /^Entrar$/ }).click()
	await expect(page).toHaveURL(/\/dwhub$/)
	return api
}

function empreendimentoPronto(api: ApiFalsa, extra: Partial<Empreendimento> = {}): Empreendimento {
	const e: Empreendimento = {
		id: api.novoId(),
		nome: 'Reserva do Vale',
		endereco: {
			logradouro: 'Rua A',
			numero: '10',
			bairro: 'Centro',
			cidade: 'João Pessoa',
			uf: 'PB',
			cep: '58000-000',
		},
		descricao: '',
		caracteristicas: [],
		galeria: [],
		publicado: false,
		...extra,
	}
	api.empreendimentos.push(e)
	return e
}

/** Um PNG de 1×1 de verdade: o navegador precisa de um arquivo para o `input` escolher. */
const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64',
)

test.describe('Hub · cadastro do estoque', () => {
	/**
	 * Na largura do pen (1440): a 1280 do "Desktop Chrome" a navbar da A09, com a ação longa "Novo
	 * empreendimento", não cabe e vira gaveta (#233), e a ação fica dentro dela (task 100).
	 */
	test.use({ viewport: { width: 1440, height: 900 } })
	/** Task 93 (reunião de 08/10): sem unidade, o empreendimento leva o valor do prédio, e a A09 mostra. */
	test('caminho feliz: cria o empreendimento com galeria e valor, e vê na lista', async ({ page }) => {
		const api = await entrar(page, PERFIL.GERENTE)
		await page.goto('/dwhub/imoveis')
		await page.getByRole('button', { name: 'Novo empreendimento' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis\/novo$/)

		await page.getByLabel('Nome do empreendimento').fill('Mirante do Cabo Branco')
		await page.getByLabel('Valor do empreendimento').fill('281.000')
		await page.getByLabel('CEP').fill('58038000')
		// O ViaCEP preenche o resto do endereço.
		await expect(page.getByLabel('Logradouro')).toHaveValue('Avenida Cabo Branco')
		await expect(page.getByLabel('UF')).toHaveValue('PB')
		await page.getByLabel('Número', { exact: true }).fill('1200')
		await page.getByLabel('Características').fill('Piscina\nAcademia')

		await page
			.locator('input[type="file"]')
			.setInputFiles({ name: 'fachada.png', mimeType: 'image/png', buffer: PNG })
		await expect(page.getByRole('button', { name: 'Remover imagem 1' })).toBeVisible()

		await page.getByRole('button', { name: 'Criar empreendimento' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/)

		// A galeria foi como chave do storage, nunca como a URL (blob: ou assinada).
		const [criado] = api.corpos('POST', '/empreendimentos') as {
			galeria: string[]
			caracteristicas: string[]
			valor: string | null
		}[]
		expect(criado?.galeria).toHaveLength(1)
		expect(criado?.galeria[0]).toMatch(/^fotos\/[0-9a-f-]+\.png$/)
		expect(criado?.caracteristicas).toEqual(['Piscina', 'Academia'])
		expect(criado?.valor).toBe('281000.00')

		const linha = page.getByRole('article', { name: 'Mirante do Cabo Branco' })
		await expect(linha).toContainText('R$ 281.000')
		await expect(linha).toContainText('Pré-lançamento')
	})

	/** Duda, D-17: a parcela, os quartos, a metragem e a entrega, que o atendimento do Instagram informa. */
	test('cria com os campos do atendimento, e a edição os mostra e apaga o que ficou em branco', async ({
		page,
	}) => {
		const api = await entrar(page, PERFIL.GERENTE)
		await page.goto('/dwhub/imoveis/novo')
		await page.getByLabel('Nome do empreendimento').fill('Mirante do Cabo Branco')
		await page.getByLabel('Parcela a partir de').fill('1.050,50')
		await page.getByLabel('Quartos').fill('2 ou 3 quartos')
		await page.getByLabel('Metragem').fill('45 a 52 m²')
		await page.getByLabel('Entrega').fill('Pronto para morar')
		await page.getByRole('button', { name: 'Criar empreendimento' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/)
		expect(api.corpos('POST', '/empreendimentos')[0]).toMatchObject({
			parcelaAPartirDe: '1050.50',
			quartos: '2 ou 3 quartos',
			metragem: '45 a 52 m²',
			entrega: 'Pronto para morar',
		})

		const [e] = api.empreendimentos
		await page.goto(`/dwhub/imoveis/${e?.id}/editar`)
		await expect(page.getByLabel('Parcela a partir de')).toHaveValue('1.050,50')
		await expect(page.getByLabel('Quartos')).toHaveValue('2 ou 3 quartos')
		await expect(page.getByLabel('Metragem')).toHaveValue('45 a 52 m²')
		await expect(page.getByLabel('Entrega')).toHaveValue('Pronto para morar')
		await page.getByLabel('Entrega').fill('')
		await page.getByRole('button', { name: 'Salvar alterações' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/)
		expect(api.corpos('PUT', `/empreendimentos/${e?.id}`)[0]).toMatchObject({
			parcelaAPartirDe: '1050.50',
			entrega: null,
		})
	})

	test('parcela e texto longo demais mostram o erro no campo e não chamam a API', async ({ page }) => {
		const api = await entrar(page, PERFIL.GERENTE)
		const e = empreendimentoPronto(api)
		await page.goto(`/dwhub/imoveis/${e.id}/editar`)
		await page.getByLabel('Parcela a partir de').fill('0')
		await page.getByLabel('Quartos').fill('x'.repeat(41))
		await page.getByRole('button', { name: 'Salvar alterações' }).click()
		await expect(page.getByText('Parcela inválida. Use só números, como 850,00.')).toBeVisible()
		await expect(page.getByText('Quartos passa de 40 caracteres.')).toBeVisible()
		expect(api.corpos('PUT', `/empreendimentos/${e.id}`)).toEqual([])
	})

	test('valor do empreendimento fora do formato mostra erro no campo e não chama a API', async ({ page }) => {
		const api = await entrar(page, PERFIL.GERENTE)
		const e = empreendimentoPronto(api)

		await page.goto(`/dwhub/imoveis/${e.id}/editar`)
		await page.getByLabel('Valor do empreendimento').fill('trezentos mil')
		await page.getByRole('button', { name: 'Salvar alterações' }).click()

		await expect(page.getByText('Valor inválido. Use só números, como 281.000,00.')).toBeVisible()
		await expect(page.getByLabel('Valor do empreendimento')).toHaveAttribute('aria-invalid', 'true')
		expect(api.corpos('PUT', `/empreendimentos/${e.id}`)).toEqual([])
	})

	test('editar o empreendimento não perde a galeria já enviada', async ({ page }) => {
		const api = await entrar(page, PERFIL.GERENTE)
		// Uma foto antiga (bucket privado, assinada) e uma nova (bucket público): as duas continuam.
		const e = empreendimentoPronto(api, { galeria: ['galeria/capa.jpg', 'fotos/sala.png'] })

		// a página do empreendimento é a edição dele desde a task 93 (a A10, das unidades, saiu)
		await page.goto(`/dwhub/imoveis/${e.id}`)
		await expect(page.getByLabel('Nome do empreendimento')).toHaveValue('Reserva do Vale')
		await expect(page.getByRole('img', { name: 'Imagem 1 da galeria' })).toHaveAttribute(
			'src',
			`${STORAGE}/assinada/galeria/capa.jpg?token=1h`,
		)
		await expect(page.getByRole('img', { name: 'Imagem 2 da galeria' })).toHaveAttribute(
			'src',
			`${STORAGE}/public/empreendimentos/fotos/sala.png`,
		)
		await page.getByLabel('Nome do empreendimento').fill('Reserva do Vale II')
		await page.getByRole('button', { name: 'Salvar alterações' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/)

		const [editado] = api.corpos('PUT', `/empreendimentos/${e.id}`) as { nome: string; galeria: string[] }[]
		expect(editado?.nome).toBe('Reserva do Vale II')
		// As chaves (`galeriaChaves`), não as URLs assinadas que a leitura também devolve.
		expect(editado?.galeria).toEqual(['galeria/capa.jpg', 'fotos/sala.png'])
	})

	/** Task 93: com a A10 fora, publicar e ocultar ficam na linha da A09. */
	test('publicar e ocultar trocam o selo entre Pré-lançamento e Publicado', async ({ page }) => {
		const api = await entrar(page, PERFIL.GERENTE)
		const e = empreendimentoPronto(api)

		await page.goto('/dwhub/imoveis')
		const linha = page.getByRole('article', { name: e.nome })
		await expect(linha.getByText('Pré-lançamento', { exact: true })).toBeVisible()
		await linha.getByRole('button', { name: 'Publicar no app' }).click()
		await expect(linha.getByText('Publicado', { exact: true })).toBeVisible()
		await linha.getByRole('button', { name: 'Ocultar do app' }).click()
		await expect(linha.getByText('Pré-lançamento', { exact: true })).toBeVisible()
		expect(api.corpos('PATCH', `/empreendimentos/${e.id}/publicacao`)).toEqual([
			{ publicado: true },
			{ publicado: false },
		])
	})

	test('CORRETOR não abre nenhuma das telas novas', async ({ page }) => {
		const api = await entrar(page, PERFIL.CORRETOR)
		const e = empreendimentoPronto(api)
		for (const rota of ['/dwhub/imoveis/novo', `/dwhub/imoveis/${e.id}/editar`]) {
			await page.goto(rota)
			await expect(page).toHaveURL(/\/dwhub\/sem-permissao\?.*exigido=GERENTE/)
		}
		expect(api.corpos('GET', /^\/empreendimentos/)).toEqual([])
	})
	test('a galeria guarda a ordem da escolha, não a do fim do envio', async ({ page }) => {
		const api = await entrar(page, PERFIL.GERENTE)
		api.envioLentoAcimaDe = PNG.length
		const grande = Buffer.concat([PNG, Buffer.alloc(4096)])
		await page.goto('/dwhub/imoveis/novo')
		await page.locator('input[type="file"]').setInputFiles([
			{ name: 'capa.png', mimeType: 'image/png', buffer: grande },
			{ name: 'sala.png', mimeType: 'image/png', buffer: PNG },
		])
		await expect(page.getByRole('button', { name: 'Remover imagem 2' })).toBeVisible()
		await page.getByLabel('Nome do empreendimento').fill('Mirante')
		await page.getByLabel('CEP').fill('58038000')
		await expect(page.getByLabel('Logradouro')).toHaveValue('Avenida Cabo Branco')
		await page.getByLabel('Número', { exact: true }).fill('1')
		await page.getByRole('button', { name: 'Criar empreendimento' }).click()
		await expect(page).toHaveURL(/\/dwhub\/imoveis$/)

		const [criado] = api.corpos('POST', '/empreendimentos') as { galeria: string[] }[]
		// A capa (a primeira escolhida, a grande e lenta) continua primeira.
		expect(criado?.galeria.map(chave => api.tamanhoDaChave.get(chave))).toEqual([grande.length, PNG.length])
	})

	test('imagem acima do limite de arquivo diz o limite', async ({ page }) => {
		const api = await entrar(page, PERFIL.GERENTE)
		api.limiteMb = 0.00001 // ~10 bytes: o PNG de teste passa
		await page.goto('/dwhub/imoveis/novo')
		await page
			.locator('input[type="file"]')
			.setInputFiles({ name: 'fachada.png', mimeType: 'image/png', buffer: PNG })
		await expect(page.getByText('fachada.png passa do limite de 0.00001 MB por arquivo.')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Remover imagem 1' })).toHaveCount(0)
	})

	test('resposta do ViaCEP para um CEP que saiu do campo é descartada, e redigitar busca de novo', async ({
		page,
	}) => {
		const api = await entrar(page, PERFIL.GERENTE)
		api.atrasoDoViaCep = 800
		await page.goto('/dwhub/imoveis/novo')
		const cep = page.getByLabel('CEP')
		await cep.fill('58038000')
		await cep.fill('5803800')
		await page.waitForTimeout(1200)
		await expect(page.getByLabel('Logradouro')).toHaveValue('')

		await cep.fill('58038000')
		await expect(page.getByLabel('Logradouro')).toHaveValue('Avenida Cabo Branco')
	})
})

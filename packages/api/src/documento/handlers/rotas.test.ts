import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { rotasExternas, rotasInternas } from '@documento/handlers'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { AbrirArquivoDoDocumento } from '@documento/usecases'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { SHARED_REGISTRY } from '@shared/registry'
import { BaseError } from '@shared/types/BaseError'
import { registerAll } from '@shared/types/Registry'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'

const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

let usuarioAtual: AuthenticatedUser | undefined
let clienteIdAtual: string | undefined

/**
 * Um `Hono` só com `createRouter` + `rotasInternas`, e não `createApp`: `createApp` amarra a
 * autenticação real, que verifica assinatura de JWT contra o Supabase e não tem por que
 * entrar num teste de ordenação de rota. O molde é o de `shared/http/Router.test.ts`: o
 * usuário do contexto vem de uma variável de teste, não de um token.
 */
function montarApp(): Hono<HonoEnv> {
	const app = new Hono<HonoEnv>()
	app.use('*', async (c, next) => {
		if (usuarioAtual) c.set('usuario', usuarioAtual)
		if (clienteIdAtual) c.set('clienteId', clienteIdAtual)
		await next()
	})
	rotasInternas(createRouter(app))
	return app
}

/**
 * A prova de verdade da task 12: `rotasExternas` e `rotasInternas` montadas juntas, na mesma
 * ordem de `src/index.ts` (externa antes da interna). É a única configuração em que a
 * sombra do Hono aparece — `montarApp()` acima só monta a interna, e nunca pegaria uma
 * rota externa que voltasse a disputar `/documentos`.
 */
function montarAppComExternaEInterna(): Hono<HonoEnv> {
	const app = new Hono<HonoEnv>()
	app.use('*', async (c, next) => {
		if (usuarioAtual) c.set('usuario', usuarioAtual)
		if (clienteIdAtual) c.set('clienteId', clienteIdAtual)
		await next()
	})
	const rota = createRouter(app)
	rotasExternas(rota)
	rotasInternas(rota)
	return app
}

describe('rotas do documento', () => {
	let app: Hono<HonoEnv>

	beforeAll(() => {
		registerAll(container, DOCUMENTO_REGISTRY.mock)
		registerAll(container, CLIENTE_REGISTRY.mock)
		registerAll(container, NEGOCIACAO_REGISTRY.mock)
		registerAll(container, JORNADA_REGISTRY.mock)
		registerAll(container, EQUIPE_REGISTRY.mock)
		registerAll(container, SHARED_REGISTRY.mock)
		app = montarApp()
	})

	beforeEach(() => {
		usuarioAtual = undefined
		clienteIdAtual = undefined
	})

	afterAll(() => {
		container.clearInstances()
	})

	/**
	 * A prova de verdade não é "não é 404": autenticado ou não, `/documentos/:id` também não
	 * devolveria 404 de rota ausente, e o teste passaria mesmo com a ordem errada. Só
	 * autenticado como correspondente dá para ver a diferença — registrado depois de `:id`,
	 * "revisao" cairia em `ObterDocumento`, que rejeita "revisao" como id (não é uuid) com
	 * 400, nunca com os 200 da fila de verdade.
	 */
	it('a rota fixa de revisão vem antes da rota com :id', async () => {
		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }

		const resposta = await app.request('/documentos/revisao')

		expect(resposta.status).toBe(200)
		expect(await resposta.json()).toEqual({ documentos: [], limite: 50, offset: 0 })
	})

	it('a rota fixa de devolvidos vem antes da rota com :id', async () => {
		usuarioAtual = { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR }

		const resposta = await app.request('/documentos/devolvidos')

		expect(resposta.status).toBe(200)
		expect(await resposta.json()).toEqual({ documentos: [], limite: 50, offset: 0 })
	})

	/** O "Ver histórico" da B09 (task 14): fora da carteira, 404 como a B09; o correspondente, 403. */
	it('GET /clientes/:id/documentos/historico chega em HistoricoDosDocumentos, com o recorte da B09', async () => {
		usuarioAtual = { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR }
		const resposta = await app.request(`/clientes/${randomUUID()}/documentos/historico`)
		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toMatchObject({ error: 'CLIENTE_NAO_ENCONTRADO' })

		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		expect((await app.request(`/clientes/${randomUUID()}/documentos/historico`)).status).toBe(403)
	})

	/**
	 * Task 89: as duas portas do documento personalizado chegam aos usecases (só eles lançam este 404), e
	 * `/documentos/personalizados` não cai em `/documentos/:id`. Resolver pelo container também prova que
	 * a injeção não perdeu o tipo de nenhum repositório (o `import type` do Biome, ver o CLAUDE.md).
	 */
	it('pedir e anexar documento personalizado chegam aos usecases', async () => {
		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		const negociacaoId = randomUUID()

		const pedido = await app.request(`/negociacoes/${negociacaoId}/documentos-personalizados`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ nome: 'Declaração do empregador', descricao: 'Com o salário de setembro' }),
		})
		expect(pedido.status).toBe(404)
		expect(await pedido.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })

		const anexo = await app.request('/documentos/personalizados', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				negociacaoId,
				nome: 'Declaração do empregador',
				descricao: 'Com o salário de setembro',
				nomeArquivo: 'declaracao.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1000,
			}),
		})
		expect(anexo.status).toBe(404)
		expect(await anexo.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
	})

	/**
	 * Task 97: o cancelamento do pedido chega ao usecase (só ele lança este 404), com a injeção dos quatro
	 * repositórios resolvida pelo container.
	 */
	it('DELETE /documentos/personalizados/:id chega em CancelarPedidoDeDocumento', async () => {
		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		const resposta = await app.request(`/documentos/personalizados/${randomUUID()}`, { method: 'DELETE' })

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO' })
	})

	/** A B09 ganhou a vaga personalizada (task 89) no construtor: a injeção ainda resolve. */
	it('GET /clientes/:id/documentos chega em ListarDocumentosDoCliente', async () => {
		usuarioAtual = { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR }
		const resposta = await app.request(`/clientes/${randomUUID()}/documentos`)

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toMatchObject({ error: 'CLIENTE_NAO_ENCONTRADO' })
	})

	/** `:id` continua funcionando para um uuid de verdade — a rota fixa não engoliu ela. */
	it('a rota com :id ainda responde para um documento que não existe', async () => {
		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }

		const resposta = await app.request(`/documentos/${randomUUID()}`)

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
	})

	/** O visualizador da C03: a rota existe, exige sessão e chega ao usecase (só ele lança este 404). */
	it('GET /documentos/:id/arquivo chega em AbrirArquivoDoDocumento', async () => {
		const url = `/documentos/${randomUUID()}/arquivo`
		expect((await app.request(url)).status).toBe(401)

		usuarioAtual = { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		const resposta = await app.request(url)

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
	})

	/** Task 34: o PDF que não carimba não sai; a rota responde 409 com o código, e a tela o explica. */
	it('GET /documentos/:id/arquivo mapeia DOCUMENTO_NAO_CARIMBAVEL para 409', async () => {
		const recusa = {
			name: 'abrir_arquivo_do_documento',
			execute: async () => {
				throw new BaseError('DOCUMENTO_NAO_CARIMBAVEL')
			},
		}
		const appComRecusa = new Hono<HonoEnv>()
		appComRecusa.use('*', async (c, next) => {
			c.set('usuario', { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE })
			await next()
		})
		container.register(AbrirArquivoDoDocumento, { useValue: recusa as unknown as AbrirArquivoDoDocumento })
		try {
			rotasInternas(createRouter(appComRecusa))
			const resposta = await appComRecusa.request(`/documentos/${randomUUID()}/arquivo`)
			expect(resposta.status).toBe(409)
			expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_NAO_CARIMBAVEL' })
		} finally {
			container.register(AbrirArquivoDoDocumento, { useClass: AbrirArquivoDoDocumento })
		}
	})

	it('a confirmação externa exige token de cliente e usa o id da rota', async () => {
		const app = montarAppComExternaEInterna()
		const url = `/documentos/onboarding/${randomUUID()}/confirmar`
		const anonimo = await app.request(url, { method: 'POST' })
		expect(anonimo.status).toBe(401)
		clienteIdAtual = CLIENTE
		const autenticado = await app.request(url, { method: 'POST' })
		expect(autenticado.status).toBe(404)
		expect(await autenticado.json()).toMatchObject({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
	})

	it('sem sessão, a rota de revisão responde 401 e não 500', async () => {
		expect((await app.request('/documentos/revisao')).status).toBe(401)
	})

	/**
	 * A prova de verdade da task 12, e não só um comentário em `handlers/external.ts`:
	 * `rotasExternas` e `rotasInternas` montadas juntas, na mesma ordem de `src/index.ts`
	 * (externa antes da interna) — a única configuração em que a sombra do Hono apareceria.
	 * `beforeAll`/`afterAll` do describe de fora já registraram tudo que os dois usecases
	 * precisam, `EnviarDocumentoDoOnboarding` incluído (`JornadaRepository`).
	 */
	describe('externa e interna montadas juntas', () => {
		let appCombinado: Hono<HonoEnv>

		beforeAll(() => {
			appCombinado = montarAppComExternaEInterna()
		})

		/**
		 * Se `handlers/external.ts` voltasse a registrar `POST /documentos` em vez de
		 * `POST /documentos/onboarding`, o Hono passaria a dar a rota inteira para
		 * `EnviarDocumentoDoOnboarding` (registrado primeiro, como em `src/index.ts`) — que é
		 * `publico` e nunca olha `ctx.usuario`. Esta chamada, autenticada como corretor com um
		 * corpo válido de `IniciarAnexo`, só devolve `DOCUMENTO_NAO_ENCONTRADO` (a negociação
		 * não existe) se realmente chegou em `IniciarAnexo` — `EnviarDocumentoDoOnboarding`
		 * nunca lança esse código.
		 */
		it('POST /documentos ainda alcança IniciarAnexo com a rota externa montada junto', async () => {
			usuarioAtual = { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR }

			const resposta = await appCombinado.request('/documentos', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					negociacaoId: randomUUID(),
					tipo: 'COMPROVANTE_RESIDENCIA',
					nomeArquivo: 'comprovante.pdf',
					contentType: 'application/pdf',
					tamanhoBytes: 1000,
				}),
			})

			expect(resposta.status).toBe(404)
			expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
		})

		/**
		 * O espelho do teste acima: prova que a rota externa chega em
		 * `EnviarDocumentoDoOnboarding`, e não que ela simplesmente existe.
		 * `JORNADA_NAO_ENCONTRADA` só esse usecase lança — se a chamada caísse em
		 * `IniciarAnexo` (que exige sessão de corretor) a resposta seria 401, e se a rota não
		 * existisse seria `ROTA_NAO_ENCONTRADA`.
		 */
		it('POST /documentos/onboarding alcança EnviarDocumentoDoOnboarding, não IniciarAnexo', async () => {
			clienteIdAtual = CLIENTE

			const resposta = await appCombinado.request('/documentos/onboarding', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					nomeArquivo: 'contracheque.pdf',
					contentType: 'application/pdf',
					tamanhoBytes: 1000,
				}),
			})

			expect(resposta.status).toBe(404)
			expect(await resposta.json()).toEqual({ error: 'JORNADA_NAO_ENCONTRADA' })
		})
	})
})

import 'reflect-metadata'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { rotasInternas } from '@rotina/handlers'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { createApp } from '@shared/http/App'
import { SHARED_REGISTRY } from '@shared/registry'
import { registerAll } from '@shared/types/Registry'
import { truncar } from '@test/support'
import { INSTANCE_REGISTRY as TRAFEGO_REGISTRY } from '@trafego/registry'
import { container } from 'tsyringe-neo'

const TOKEN = 'token-de-teste-das-rotinas-com-tamanho-suficiente'

/** Ver `equipe/handlers/rotas.test.ts`: o router resolve do container raiz. */
describe('rotas das rotinas', () => {
	let app: ReturnType<typeof createApp>
	const tokenOriginal = process.env.ROTINAS_TOKEN

	beforeEach(() => {
		registerAll(container, SHARED_REGISTRY.integration)
		// o passo da identidade da rotina diária (task 29, frente 4) e o que a aplicação da decisão pede
		for (const r of [
			CLIENTE_REGISTRY,
			JORNADA_REGISTRY,
			DOCUMENTO_REGISTRY,
			IDENTIDADE_REGISTRY,
			TRAFEGO_REGISTRY,
		])
			registerAll(container, r.integration)
		registerAll(container, INSTANCE_REGISTRY.integration)
		app = createApp([rotasInternas])
		process.env.ROTINAS_TOKEN = TOKEN
	})

	afterEach(() => {
		if (tokenOriginal === undefined) delete process.env.ROTINAS_TOKEN
		else process.env.ROTINAS_TOKEN = tokenOriginal
	})

	afterAll(() => {
		container.clearInstances()
	})

	const chamar = (caminho: string, headers: Record<string, string> = {}) =>
		app.request(caminho, { method: 'POST', headers })

	it('sem token, 401', async () => {
		for (const caminho of [
			'/rotinas/diaria',
			'/rotinas/reenvio',
			'/rotinas/reconsulta-de-credito',
			'/rotinas/distribuicao',
			'/rotinas/leitura-da-meta',
		]) {
			expect((await chamar(caminho)).status).toBe(401)
		}
	})

	it('token errado, do mesmo tamanho ou não, 401', async () => {
		const mesmoTamanho = 'x'.repeat(TOKEN.length)
		expect((await chamar('/rotinas/reenvio', { 'x-rotinas-token': mesmoTamanho })).status).toBe(401)
		expect((await chamar('/rotinas/reenvio', { 'x-rotinas-token': 'curto' })).status).toBe(401)
	})

	it('sem ROTINAS_TOKEN na API, a rota fica fechada (503)', async () => {
		delete process.env.ROTINAS_TOKEN
		const resposta = await chamar('/rotinas/reenvio', { 'x-rotinas-token': TOKEN })

		expect(resposta.status).toBe(503)
		expect(await resposta.json()).toEqual({ error: 'ROTINAS_DESLIGADAS' })
	})

	/** A distribuição automática (0087) nasce desligada: com o token certo, responde sem mexer em nada. */
	it('a distribuição, desligada, responde sem fazer nada', async () => {
		await truncar(['distribuicao_de_leads'])
		const distribuicao = await chamar('/rotinas/distribuicao', { 'x-rotinas-token': TOKEN })
		expect(distribuicao.status).toBe(200)
		expect(await distribuicao.json()).toMatchObject({ ligada: false, matriculados: 0, enviados: 0 })
	})

	it('a leitura da Meta lê e guarda, com o token certo', async () => {
		await truncar(['leitura_da_meta', 'campanha_de_anuncio'])
		const leitura = await chamar('/rotinas/leitura-da-meta', { 'x-rotinas-token': TOKEN })
		expect(leitura.status).toBe(200)
		expect(await leitura.json()).toEqual({ campanhas: 0, dias: 0 })
		await truncar(['leitura_da_meta', 'campanha_de_anuncio'])
	})

	it('token certo executa e devolve as contagens', async () => {
		const reenvio = await chamar('/rotinas/reenvio', { 'x-rotinas-token': TOKEN })
		expect(reenvio.status).toBe(200)
		expect(Object.keys((await reenvio.json()) as object)).toEqual(['reenviados'])

		const diaria = await chamar('/rotinas/diaria', { 'x-rotinas-token': TOKEN })
		expect(diaria.status).toBe(200)
		expect(Object.keys((await diaria.json()) as object).sort()).toEqual(
			[
				'anexosRecolhidos',
				'clientesSemContato',
				'conversasApagadas',
				'copiasExpiradas',
				'copiasOrfas',
				'falhas',
				'followUpsAvisados',
				'leadsApagados',
				'leadsSemContato',
				'mensagensApagadas',
				'processosParados',
				'pulados',
				'resumos',
			].sort(),
		)

		const lembretes = await chamar('/rotinas/lembretes', { 'x-rotinas-token': TOKEN })
		expect(lembretes.status).toBe(200)
		expect(Object.keys((await lembretes.json()) as object).sort()).toEqual(
			['enviados', 'falhas', 'pulados'].sort(),
		)
	})

	/** Task 58: o job `dw-reconsulta-de-credito` segue no pg_cron até sair à mão, e a rota o atende sem efeito. */
	it('a reconsulta de crédito responde 200 com tudo zerado', async () => {
		const reconsulta = await chamar('/rotinas/reconsulta-de-credito', { 'x-rotinas-token': TOKEN })
		expect(reconsulta.status).toBe(200)
		expect(await reconsulta.json()).toEqual({ resolvidas: 0, falhas: 0, semJornada: 0, semEfeito: 0 })
	})
})

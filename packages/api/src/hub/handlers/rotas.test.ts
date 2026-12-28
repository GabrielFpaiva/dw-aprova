import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { rotasInternas } from '@hub/handlers'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

/** Ver `equipe/handlers/rotas.test.ts`: o router resolve do container raiz. */
describe('rotas de leitura do Hub', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.integration)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	/** 401 prova que a rota existe e monta o usecase: ausente seria 404, dependência faltando 500. */
	it('toda leitura do Gerente e do correspondente existe e exige sessão', async () => {
		const rotas = [
			'/hub/gerente/visao-geral',
			'/hub/gerente/leads',
			'/hub/gerente/desempenho',
			'/hub/gerente/esteira',
			'/hub/gerente/duda',
			'/hub/admin/clientes',
			'/hub/admin/clientes/por-cpf?cpf=52998224725',
			`/hub/admin/clientes/${randomUUID()}`,
			`/hub/admin/negociacoes/${randomUUID()}`,
			`/hub/admin/clientes/${randomUUID()}/interesses`,
			`/hub/admin/clientes/${randomUUID()}/visitas`,
			`/hub/admin/clientes/${randomUUID()}/historico`,
			`/hub/admin/negociacoes/${randomUUID()}/visitas`,
			`/hub/admin/negociacoes/${randomUUID()}/historico`,
			'/hub/admin/financiamentos',
			'/hub/admin/imoveis',
			`/hub/admin/imoveis/${randomUUID()}`,
			'/hub/admin/equipe',
			'/hub/admin/auditoria',
			'/hub/correspondente/visao-geral',
			`/hub/correspondente/processos/${randomUUID()}`,
			`/hub/correspondente/processos/${randomUUID()}/historico`,
			`/hub/corretor/processos/${randomUUID()}/simulacao`,
			`/hub/correspondente/documentos/${randomUUID()}`,
			'/hub/correspondente/disponibilidade',
			'/hub/busca?q=ana',
			'/financeiros',
			'/financeiros?etapa=NOTA_EMITIDA',
		]

		for (const caminho of rotas) {
			const resposta = await app.request(caminho)
			expect({ caminho, status: resposta.status }).toEqual({ caminho, status: 401 })
		}
	})

	/**
	 * Task 59: `/hub/dono/*` virou `/hub/gerente/*`. Os caminhos antigos seguem por um deploy, para o
	 * site de antes (a Vercel e o Render sobem em momentos diferentes) não quebrar contra a API nova.
	 */
	it('os caminhos antigos do Dono seguem como apelido', async () => {
		for (const caminho of ['/hub/dono/visao-geral', '/hub/dono/leads']) {
			const resposta = await app.request(caminho)
			expect({ caminho, status: resposta.status }).toEqual({ caminho, status: 401 })
		}
	})

	/** Hub sem admin, fase 2E: as leituras que só o admin tinha saíram com as telas dele. */
	it('as leituras órfãs do admin não existem mais', async () => {
		const rotas = [
			'/hub/admin/visao-geral',
			'/hub/admin/leads',
			'/hub/admin/negociacoes',
			`/hub/admin/financiamentos/${randomUUID()}`,
		]

		for (const caminho of rotas) {
			const resposta = await app.request(caminho)
			expect({ caminho, status: resposta.status }).toEqual({ caminho, status: 404 })
		}
	})
})

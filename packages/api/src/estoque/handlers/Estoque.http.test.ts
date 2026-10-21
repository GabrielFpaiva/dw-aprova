import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { Empreendimento, Unidade } from '@estoque/entities'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import { Papel } from '@shared/auth/Papel'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { criarAutenticacao } from '@shared/http/middlewares/Authentication'
import { criarIdentidadeDeCliente } from '@shared/http/middlewares/IdentidadeDeCliente'
import { createRouter } from '@shared/http/Router'
import { SHARED_REGISTRY } from '@shared/registry'
import { BaseError } from '@shared/types/BaseError'
import { registerAll } from '@shared/types/Registry'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasExternas, rotasInternas } from './index'

/**
 * Anexo B, item 42, pelo caminho HTTP inteiro: as leituras do estoque viraram `publico` para aceitar
 * o token do app, e quem decide quem entra passa a ser o próprio usecase. Aqui entram os dois
 * middlewares de identidade de verdade (só a verificação de assinatura é trocada), para provar quem
 * lê o quê: anônimo e token inválido seguem 401, a equipe desativada não vira "app" e recebe 403
 * `CONTA_DESATIVADA` (task 106.9), e o token de cliente vê só o publicado e, dele, só a unidade
 * disponível — sem motivo de bloqueio.
 */
const GERENTE = '11111111-1111-4111-8111-111111111111'
const DESATIVADO = '44444444-4444-4444-8444-444444444444'
const GERENTE_DESATIVADO = '55555555-5555-4555-8555-555555555555'
const CLIENTE = '33333333-3333-4333-8333-333333333333'

const naoAutenticado = () => new BaseError('NAO_AUTENTICADO')

interface Corpo {
	empreendimentos: { nome: string }[]
	unidades: Record<string, unknown>[]
}

describe('estoque · leitura pelo app (HTTP)', () => {
	let app: Hono<HonoEnv>
	let publicado: Empreendimento
	let oculto: Empreendimento
	let bloqueadaDoOculto: Unidade

	beforeAll(async () => {
		registerAll(container, SHARED_REGISTRY.mock)
		registerAll(container, ESTOQUE_REGISTRY.mock)
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		const empreendimentos = container.resolve(EmpreendimentoRepository as any) as EmpreendimentoRepository
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		const unidades = container.resolve(UnidadeRepository as any) as UnidadeRepository

		const dados = {
			endereco: {
				logradouro: 'Rua das Flores',
				numero: '10',
				bairro: 'Centro',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58000-000',
			},
			descricao: 'Apartamentos',
			caracteristicas: [],
			galeria: [],
		}
		publicado = Empreendimento.criar({ ...dados, nome: 'Publicado' })
		publicado.publicar()
		await empreendimentos.save(publicado)
		oculto = Empreendimento.criar({ ...dados, nome: 'Oculto' })
		await empreendimentos.save(oculto)

		const nova = (empreendimentoId: string, numero: string) =>
			Unidade.criar({
				empreendimentoId,
				bloco: 'A',
				numero,
				andar: 1,
				planta: '2Q',
				quartos: 2,
				metragem: 48,
				valor: '210000.00',
			})
		await unidades.save(nova(publicado.id.value, '101'))
		const bloqueada = nova(publicado.id.value, '102')
		bloqueada.bloquear('reservada para a diretoria')
		await unidades.save(bloqueada)
		const emNegociacao = nova(publicado.id.value, '103')
		emNegociacao.entrarEmNegociacao()
		await unidades.save(emNegociacao)
		bloqueadaDoOculto = nova(oculto.id.value, '201')
		await unidades.save(bloqueadaDoOculto)

		const tokens: Record<string, { id: string; ativo: boolean; papel: Papel }> = {
			'hub-gerente': { id: GERENTE, ativo: true, papel: Papel.GERENTE },
			'hub-desativado': { id: DESATIVADO, ativo: false, papel: Papel.CORRETOR },
			'hub-gerente-desativado': { id: GERENTE_DESATIVADO, ativo: false, papel: Papel.GERENTE },
		}
		app = new Hono<HonoEnv>()
		app.use(
			'*',
			criarAutenticacao({
				verificar: async token => {
					const t = tokens[token]
					if (!t) throw naoAutenticado()
					return { id: t.id, email: `${t.id}@dw.com`, papel: t.papel }
				},
				buscarPerfil: async id => {
					const t = Object.values(tokens).find(x => x.id === id)
					return t ? { papel: t.papel, ativo: t.ativo } : null
				},
			}),
		)
		app.use(
			'*',
			criarIdentidadeDeCliente({
				verificar: async token => {
					if (token !== 'app-cliente') throw naoAutenticado()
					return CLIENTE
				},
			}),
		)
		const rota = createRouter(app)
		rotasExternas(rota)
		rotasInternas(rota)
	})

	afterAll(() => {
		container.clearInstances()
	})

	const ler = async (caminho: string, token?: string) => {
		const resposta = await app.request(caminho, {
			headers: token ? { authorization: `Bearer ${token}` } : {},
		})
		return { status: resposta.status, body: (await resposta.json()) as Corpo }
	}

	for (const [quem, token] of [
		['anônimo', undefined],
		['token inválido', 'lixo'],
	] as const) {
		it(`${quem}: 401 no catálogo, no detalhe e nas unidades`, async () => {
			for (const base of ['/empreendimentos', '/empreendimentos-admin']) {
				expect((await ler(base, token)).status).toBe(401)
				expect((await ler(`${base}/${publicado.id.value}`, token)).status).toBe(401)
				expect((await ler(`${base}/${publicado.id.value}/unidades`, token)).status).toBe(401)
			}
		})
	}

	/**
	 * Task 106.9: as três leituras são `publico` e recusam no `handle` (`exigirContaOuApp`). A conta da
	 * equipe desativada não vira "app" nem volta ao login: recebe o 403 que leva ao aviso.
	 */
	for (const [quem, token] of [
		['corretor desativado', 'hub-desativado'],
		['gerente desativado', 'hub-gerente-desativado'],
	] as const) {
		it(`${quem}: 403 CONTA_DESATIVADA no catálogo, no detalhe e nas unidades`, async () => {
			for (const base of ['/empreendimentos', '/empreendimentos-admin']) {
				for (const caminho of [
					base,
					`${base}/${publicado.id.value}`,
					`${base}/${publicado.id.value}/unidades`,
				]) {
					const resposta = await app.request(caminho, { headers: { authorization: `Bearer ${token}` } })
					expect(resposta.status).toBe(403)
					expect(await resposta.json()).toEqual({ error: 'CONTA_DESATIVADA' })
				}
			}
		})
	}

	it('token de cliente: só o publicado, e dele só a unidade disponível, sem motivo de bloqueio', async () => {
		for (const base of ['/empreendimentos', '/empreendimentos-admin']) {
			const lista = await ler(base, 'app-cliente')
			expect(lista.status).toBe(200)
			expect(lista.body.empreendimentos.map(e => e.nome)).toEqual(['Publicado'])

			const unidades = await ler(`${base}/${publicado.id.value}/unidades`, 'app-cliente')
			expect(unidades.status).toBe(200)
			expect(unidades.body.unidades).toHaveLength(1)
			expect(unidades.body.unidades[0]).toMatchObject({
				numero: '101',
				estado: 'DISPONIVEL',
				motivoBloqueio: null,
			})
			expect(JSON.stringify(unidades.body)).not.toContain('diretoria')
		}
	})

	it('token de cliente com o id de um empreendimento oculto: 404 no detalhe e nas unidades', async () => {
		for (const base of ['/empreendimentos', '/empreendimentos-admin']) {
			expect((await ler(`${base}/${oculto.id.value}`, 'app-cliente')).status).toBe(404)
			const unidades = await ler(`${base}/${oculto.id.value}/unidades`, 'app-cliente')
			expect(unidades.status).toBe(404)
			expect(JSON.stringify(unidades.body)).not.toContain(bloqueadaDoOculto.id.value)
		}
	})

	/** Task 74: a landing lê sem token nenhum, e a vitrine devolve só o publicado para qualquer um. */
	it('vitrine: anônima responde 200 só com o publicado; a equipe também só vê o publicado ali', async () => {
		for (const token of [undefined, 'hub-gerente', 'app-cliente']) {
			const vitrine = await ler('/vitrine/empreendimentos', token)
			expect(vitrine.status).toBe(200)
			expect(vitrine.body.empreendimentos.map(e => e.nome)).toEqual(['Publicado'])
			expect(JSON.stringify(vitrine.body)).not.toContain('diretoria')
		}
	})

	/** Review da #178: rota anônima e sem limite; um cache curto segura a repetição na borda. */
	it('vitrine: resposta com cache público curto; o catálogo do app não', async () => {
		const vitrine = await app.request('/vitrine/empreendimentos')
		expect(vitrine.headers.get('cache-control')).toBe('public, max-age=60')
		const catalogo = await app.request('/empreendimentos', {
			headers: { authorization: 'Bearer app-cliente' },
		})
		expect(catalogo.headers.get('cache-control')).toBeNull()
	})

	it('o Gerente segue vendo tudo, com o motivo do bloqueio', async () => {
		const lista = await ler('/empreendimentos-admin', 'hub-gerente')
		expect(lista.body.empreendimentos.map(e => e.nome).sort()).toEqual(['Oculto', 'Publicado'])
		const unidades = await ler(`/empreendimentos-admin/${publicado.id.value}/unidades`, 'hub-gerente')
		expect(unidades.body.unidades).toHaveLength(3)
		expect(JSON.stringify(unidades.body)).toContain('diretoria')
	})
})

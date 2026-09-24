import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as DOCUMENTO } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE } from '@equipe/registry'
import { Unidade } from '@estoque/entities'
import { INSTANCE_REGISTRY as ESTOQUE } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCIAMENTO } from '@financiamento/registry'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import { INSTANCE_REGISTRY as SOLICITACAO } from '@solicitacao/registry'
import { TestBed, truncar } from '@test/support'
import { CONDUCAO } from '@test/support/conducao'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { INSTANCE_REGISTRY } from '../registry'
import { rotasInternas } from './index'

const corretor: AuthenticatedUser = { id: CONDUCAO.CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR }

// Handlers e Router reais; só a identidade já autenticada vem do teste.
describe('conducao · HTTP', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	let usuario: AuthenticatedUser | undefined
	let negociacaoId: string
	let unidadeNova: string

	const unidade = (numero: string) =>
		Unidade.criar({
			empreendimentoId: CONDUCAO.EMPREENDIMENTO,
			bloco: 'A',
			numero,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		bed = await TestBed.create('mock', {
			registries: [INSTANCE_REGISTRY, SOLICITACAO, NEGOCIACAO, ESTOQUE, FINANCIAMENTO, DOCUMENTO, EQUIPE],
		})
		for (const entry of INSTANCE_REGISTRY.mock) {
			// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
			container.registerInstance(entry.token as any, bed.resolve(entry.token))
		}

		const unidades = bed.resolve<UnidadeRepository>(UnidadeRepository)
		const atual = unidade('101')
		atual.entrarEmNegociacao()
		await unidades.save(atual)
		const nova = unidade('102')
		await unidades.save(nova)
		unidadeNova = nova.id.value

		const negociacao = Negociacao.criar({
			clienteId: CONDUCAO.CLIENTE,
			unidadeId: atual.id.value,
			corretorId: CONDUCAO.CORRETOR,
			interesseId: CONDUCAO.INTERESSE,
			correspondenteId: null,
		})
		await bed.resolve<NegociacaoRepository>(NegociacaoRepository).save(negociacao)
		negociacaoId = negociacao.id.value

		app = new Hono<HonoEnv>()
		usuario = corretor
		app.use('*', async (c, next) => {
			if (usuario) c.set('usuario', usuario)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	afterEach(async () => {
		await bed.destroy()
		registerAll(container, INSTANCE_REGISTRY.mock)
		container.clearInstances()
	})

	const chamar = async (path: string, body: unknown) => {
		const response = await app.request(path, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		})
		return { status: response.status, body: await response.json() }
	}

	it('as três rotas respondem e traduzem os erros de negócio', async () => {
		expect(
			await chamar(`/negociacoes/${negociacaoId}/aviso-de-desistencia`, { motivo: 'quer desistir' }),
		).toEqual({
			status: 409,
			body: { error: 'ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA' },
		})
		expect(
			await chamar(`/negociacoes/${negociacaoId}/troca-de-unidade`, {
				unidadeNovaId: unidadeNova,
				motivo: 'andar alto',
			}),
		).toEqual({ status: 200, body: { unidadeId: unidadeNova } })
		expect(
			await chamar(`/negociacoes/${negociacaoId}/troca-de-unidade`, {
				unidadeNovaId: unidadeNova,
				motivo: 'de novo',
			}),
		).toEqual({ status: 409, body: { error: 'TROCA_PELA_MESMA_UNIDADE' } })
		expect((await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: '' })).status).toBe(400)
		expect(await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: 'cliente desistiu' })).toEqual(
			{
				status: 200,
				body: { etapa: 'CANCELADA', processoEncerradoId: null },
			},
		)
		expect(await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: 'de novo' })).toEqual({
			status: 409,
			body: { error: 'NEGOCIACAO_ENCERRADA' },
		})
	})

	it('fora da carteira é 404; correspondente é 403', async () => {
		usuario = { ...corretor, id: crypto.randomUUID() }
		expect((await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: 'x' })).status).toBe(404)

		usuario = { id: crypto.randomUUID(), email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		expect(
			(
				await chamar(`/negociacoes/${negociacaoId}/troca-de-unidade`, {
					unidadeNovaId: unidadeNova,
					motivo: 'x',
				})
			).status,
		).toBe(403)
	})
})

import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { INSTANCE_REGISTRY as CLIENTE } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY as EQUIPE } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { Unidade } from '@estoque/entities'
import { INSTANCE_REGISTRY as ESTOQUE } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCEIRO } from '@financeiro/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO } from '@financiamento/registry'
import { INSTANCE_REGISTRY as FOLLOWUP } from '@followup/registry'
import { INSTANCE_REGISTRY as JORNADA } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD } from '@lead/registry'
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
			registries: [
				INSTANCE_REGISTRY,
				SOLICITACAO,
				NEGOCIACAO,
				ESTOQUE,
				FINANCIAMENTO,
				FOLLOWUP,
				DOCUMENTO,
				EQUIPE,
				CLIENTE,
				// a abertura do processo reavalia a pré-análise do cliente, que lê a jornada (task 106.5)
				JORNADA,
				// o forçar da gerente (21/12) alcança o lead e abre o financeiro na conformidade
				LEAD,
				FINANCEIRO,
			],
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
				body: {
					etapa: 'CANCELADA',
					processoEncerradoId: null,
					followUpId: null,
					followUpNovo: null,
					proximoContatoEm: null,
				},
			},
		)
		expect(await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: 'de novo' })).toEqual({
			status: 409,
			body: { error: 'NEGOCIACAO_ENCERRADA' },
		})
	})

	it('o forçar de etapa é só da gerente, pede motivo e traduz os erros (21/12)', async () => {
		const corpo = {
			entidade: 'negociacao',
			id: negociacaoId,
			para: 'INICIADA',
			de: 'INICIADA',
			direcao: 'VOLTAR',
			motivo: 'feito por fora',
		}
		expect((await chamar('/forcar-etapa', corpo)).status).toBe(403)
		usuario = { id: crypto.randomUUID(), email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		expect((await chamar('/forcar-etapa', corpo)).status).toBe(403)
		usuario = { id: crypto.randomUUID(), email: 'financeiro@dw.com', papel: Papel.FINANCEIRO }
		expect((await chamar('/forcar-etapa', corpo)).status).toBe(403)

		usuario = { id: CONDUCAO.GERENTE, email: 'gerente@dw.com', papel: Papel.GERENTE }
		expect((await chamar('/forcar-etapa', { ...corpo, motivo: '  ' })).status).toBe(400)
		expect(await chamar('/forcar-etapa', corpo)).toEqual({
			status: 422,
			body: { error: 'ETAPA_DE_DESTINO_INVALIDA' },
		})
		// a tela velha (revisão da #441): a etapa que ela mostrou não é a gravada, e nada muda
		expect(
			await chamar('/forcar-etapa', {
				...corpo,
				de: 'FINANCIAMENTO_EM_ANDAMENTO',
				para: 'CONTRATO_ASSINADO',
				direcao: 'AVANCAR',
			}),
		).toEqual({ status: 409, body: { error: 'ETAPA_MUDOU' } })
		expect((await chamar('/forcar-etapa', { ...corpo, de: undefined })).status).toBe(400)
		expect(await chamar('/forcar-etapa', { ...corpo, id: crypto.randomUUID() })).toEqual({
			status: 404,
			body: { error: 'NEGOCIACAO_NAO_ENCONTRADA' },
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

	it('a documentação anexada abre o processo com o correspondente, e traduz os erros', async () => {
		const rota = `/negociacoes/${negociacaoId}/documentacao-anexada`
		expect(await chamar(rota, {})).toEqual({ status: 409, body: { error: 'RENDA_NAO_DECLARADA' } })

		// Renda informal: a primeira leva é identidade, residência e o extrato (task 105), sem contracheque.
		await bed.resolve<ClienteRepository>(ClienteRepository).save(
			Cliente.restore({
				id: CONDUCAO.CLIENTE,
				cpf: '52998224725',
				nome: 'Cliente',
				email: null,
				telefone: null,
				corretorId: CONDUCAO.CORRETOR,
				renda: { tipo: TipoRenda.INFORMAL, valorMensalCentavos: null },
			}),
		)
		expect(await chamar(rota, {})).toEqual({ status: 409, body: { error: 'DOCUMENTACAO_INCOMPLETA' } })

		const documentos = bed.resolve<DocumentoRepository>(DocumentoRepository)
		for (const tipo of [
			TipoDocumento.RG_CPF,
			TipoDocumento.COMPROVANTE_RESIDENCIA,
			TipoDocumento.EXTRATO_BANCARIO,
		]) {
			const d = Documento.criar({
				clienteId: CONDUCAO.CLIENTE,
				negociacaoId,
				tipo,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'arquivo.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1000,
				anexadoPor: CONDUCAO.CORRETOR,
				tentativa: 1,
			})
			d.confirmarEnvio()
			await documentos.save(d)
		}
		expect(await chamar(rota, {})).toEqual({ status: 409, body: { error: 'SEM_CORRESPONDENTE_DISPONIVEL' } })

		await bed.resolve<UsuarioRepository>(UsuarioRepository).save(
			Usuario.restore({
				id: CONDUCAO.CORRESPONDENTE,
				nome: 'Correspondente',
				email: 'corresp@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}),
		)
		const aberta = await chamar(rota, {})
		expect(aberta.status).toBe(201)
		expect(aberta.body).toMatchObject({ correspondenteId: CONDUCAO.CORRESPONDENTE })
		expect(await chamar(rota, {})).toEqual({ status: 409, body: { error: 'DOCUMENTACAO_JA_SINALIZADA' } })

		usuario = { id: CONDUCAO.CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		expect((await chamar(rota, {})).status).toBe(403)
	})
})

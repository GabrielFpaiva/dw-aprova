import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { ClienteRepository } from '@cliente/repositories'
import { DocumentoRepository } from '@documento/repositories'
import { Unidade } from '@estoque/entities'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { DocumentoStorage, type MockDocumentoStorage } from '@shared/storage'
import { registerAll } from '@shared/types/Registry'
import { CLIENTE_ID } from '@test/support'
import { erroDe } from '@test/support/erro'
import {
	anexarAsDuasLevas,
	anexarPrimeiraLevaEm,
	comRendaFormal,
	correspondente,
	corretor,
	gerente,
	PDF_MINIMO,
	prepararFinanciamento,
	simulacaoComPdf,
} from '@test/support/financiamento'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { INSTANCE_REGISTRY } from '../registry'
import { rotasExternas, rotasInternas } from './index'

// Usa os handlers e o Router reais; só a identidade já autenticada é fornecida pelo teste.
describe('financiamento · HTTP e permissões', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>,
		app: Hono<HonoEnv>,
		usuario: AuthenticatedUser | undefined,
		clienteId: string | undefined
	beforeEach(async () => {
		env = await prepararFinanciamento('mock')
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		for (const entry of INSTANCE_REGISTRY.mock)
			container.registerInstance(entry.token as any, env.bed.resolve(entry.token))
		app = new Hono<HonoEnv>()
		usuario = correspondente.usuario
		clienteId = undefined
		app.use('*', async (c, next) => {
			if (usuario) c.set('usuario', usuario)
			if (clienteId) c.set('clienteId', clienteId)
			await next()
		})
		const router = createRouter(app)
		rotasInternas(router)
		rotasExternas(router)
	})
	afterEach(async () => {
		await env.bed.destroy()
		registerAll(container, INSTANCE_REGISTRY.mock)
		container.clearInstances()
	})
	const chamar = async (path: string, body?: unknown, method = 'POST') => {
		const response = await app.request(
			path,
			body === undefined
				? undefined
				: { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
		)
		return { status: response.status, body: await response.json() }
	}
	/** A análise de crédito aprovada (task 65): a simulação espera por ela. */
	const aprovar = async (id: string) => {
		const res = await chamar(`/processos-caixa/${id}/analise-de-credito`, { resultado: 'APROVADO_30' })
		expect(res).toEqual({ status: 200, body: { etapa: 'ANALISE_CREDITO' } })
	}
	/**
	 * Os marcos 2 e 4 da task 03 pelas rotas, como o correspondente: a URL de envio do formulário, o
	 * navegador sobe o PDF, a liberação com a chave e o assinado recebido. O envio à Caixa espera por eles.
	 */
	const assinar = async (id: string) => {
		usuario = correspondente.usuario
		const envio = await chamar(`/processos-caixa/${id}/formulario/envio`, {
			contentType: 'application/pdf',
			tamanhoBytes: PDF_MINIMO.byteLength,
		})
		expect(envio.status).toBe(201)
		const { chave } = envio.body as { chave: string }
		env.bed.resolve<MockDocumentoStorage>(DocumentoStorage).enviados.set(chave, {
			bytes: PDF_MINIMO,
			contentType: 'application/pdf',
		})
		expect((await chamar(`/processos-caixa/${id}/formulario`, { chave })).status).toBe(200)
		expect((await chamar(`/processos-caixa/${id}/assinado-recebido`, {})).status).toBe(200)
	}
	/** Abre pelo correspondente e, salvo `semCredito`, já aprova o crédito, como quem simula espera. */
	const abrir = async ({ semCredito = false } = {}) => {
		const quem = usuario
		usuario = correspondente.usuario
		// A renda, o estado civil e as duas levas aprovadas: a análise, o aceite e o envio as conferem (tasks 45 e 105).
		await anexarAsDuasLevas(env.bed, env.n)
		const res = await chamar('/processos-caixa', { negociacaoId: env.n.id.value })
		expect(res.status).toBe(201)
		const id = (res.body as { id: string }).id
		if (!semCredito) await aprovar(id)
		usuario = quem
		return id
	}
	/** Task 105: a análise espera a primeira leva aprovada pelo correspondente, e a rota traduz a recusa. */
	it('a análise com a primeira leva ainda em revisão responde 409 DOCUMENTOS_NAO_APROVADOS', async () => {
		await env.bed.resolve<ClienteRepository>(ClienteRepository).save(comRendaFormal(env.n.clienteId.value))
		await anexarPrimeiraLevaEm(
			env.bed.resolve<DocumentoRepository>(DocumentoRepository),
			env.n.clienteId.value,
			env.n.id.value,
			{ aprovada: false },
		)
		const { id } = (await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).body as { id: string }

		expect(await chamar(`/processos-caixa/${id}/analise-de-credito`, { resultado: 'APROVADO_30' })).toEqual({
			status: 409,
			body: { error: 'DOCUMENTOS_NAO_APROVADOS' },
		})
		expect((await chamar(`/processos-caixa/${id}`)).body).toMatchObject({
			processo: { etapa: 'DOCUMENTOS_RECEBIDOS' },
		})
	})

	/** Task 105: sem o estado civil não se sabe qual certidão a segunda leva pede, e o envio não sai. */
	it('o envio sem o estado civil do cliente responde 409 ESTADO_CIVIL_NAO_DECLARADO', async () => {
		const id = await abrir()
		expect((await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))).status).toBe(201)
		usuario = corretor.usuario
		expect((await chamar(`/processos-caixa/${id}/aceite`, {})).status).toBe(200)
		await assinar(id)
		const { estadoCivil: _, ...semEstadoCivil } = comRendaFormal(env.n.clienteId.value).props()
		await env.bed.resolve<ClienteRepository>(ClienteRepository).save(Cliente.restore(semEstadoCivil))

		expect(
			await chamar(`/processos-caixa/${id}/envio`, {
				protocolo: 'CX-9',
				enviadoEm: new Date(),
				banco: 'CAIXA',
			}),
		).toEqual({ status: 409, body: { error: 'ESTADO_CIVIL_NAO_DECLARADO' } })
	})

	/** Task 40: a API recusa pela mesma regra da C02, para quem não passa pela tela (aba velha, `curl`). */
	it('o envio à Caixa com data de amanhã ou de antes de 2000 responde 422, e o processo não anda', async () => {
		const id = await abrir()
		expect((await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))).status).toBe(201)
		usuario = corretor.usuario
		expect((await chamar(`/processos-caixa/${id}/aceite`, {})).status).toBe(200)
		await assinar(id)

		// 36 h adiante é amanhã em Fortaleza, seja qual for a hora em que o teste roda
		const amanha = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString()
		expect(
			await chamar(`/processos-caixa/${id}/envio`, { protocolo: 'CX-9', enviadoEm: amanha, banco: 'CAIXA' }),
		).toEqual({
			status: 422,
			body: { error: 'ENVIADO_EM_NO_FUTURO' },
		})
		expect(
			await chamar(`/processos-caixa/${id}/envio`, {
				protocolo: 'CX-9',
				enviadoEm: '1999-12-31T15:00:00Z',
				banco: 'CAIXA',
			}),
		).toEqual({ status: 422, body: { error: 'ENVIADO_EM_INVALIDO' } })
		expect((await chamar(`/processos-caixa/${id}`)).body).toMatchObject({
			processo: { etapa: 'AGUARDANDO_ASSINATURA' },
		})
	})

	it('wiring completo, histórico e os cinco campos públicos', async () => {
		const id = await abrir()
		expect((await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))).status).toBe(201)
		// O cliente aceita a simulação pelo corretor.
		usuario = corretor.usuario
		expect((await chamar(`/processos-caixa/${id}/aceite`, {})).status).toBe(200)
		await assinar(id)
		expect(
			(
				await chamar(`/processos-caixa/${id}/envio`, {
					protocolo: 'CX-123',
					enviadoEm: '2026-09-18T12:00:00Z',
					banco: 'CAIXA',
				})
			).status,
		).toBe(200)
		expect((await chamar(`/processos-caixa/${id}/etapa`, {}, 'PATCH')).status).toBe(200)
		expect(
			(
				await chamar(`/processos-caixa/${id}/retornos`, {
					tipo: 'CONFORMIDADE',
					descricao: 'Em conformidade',
					recebidoEm: '2026-09-18T12:00:00Z',
				})
			).status,
		).toBe(201)
		const detalhe = await chamar(`/processos-caixa/${id}`)
		expect(detalhe.status).toBe(200)
		expect(detalhe.body).toMatchObject({
			processo: { etapa: 'CONFORME' },
			simulacaoVigente: { entrada: '10000.00' },
		})
		usuario = undefined
		clienteId = CLIENTE_ID
		const publico = await chamar('/financiamento')
		expect(publico.status).toBe(200)
		expect(Object.keys(publico.body as object).sort()).toEqual(
			['situacao', 'valorUnidade', 'entrada', 'parcelaEstimada', 'atualizadoEm'].sort(),
		)
		expect(publico.body).toMatchObject({ situacao: 'CONFORME', entrada: '10000.00' })
	})
	it('análise de crédito: Gerente e correspondente registram, o corretor recebe 403, e o erro diz o motivo', async () => {
		const id = await abrir({ semCredito: true })
		usuario = corretor.usuario
		expect(
			(await chamar(`/processos-caixa/${id}/analise-de-credito`, { resultado: 'APROVADO_30' })).status,
		).toBe(403)
		usuario = gerente.usuario
		expect(await chamar(`/processos-caixa/${id}/analise-de-credito`, { resultado: 'CONDICIONADO' })).toEqual({
			status: 422,
			body: { error: 'ANALISE_DE_CREDITO_INVALIDA' },
		})
		expect(
			(await chamar(`/processos-caixa/${id}/analise-de-credito`, { resultado: 'APROVADO_50' })).status,
		).toBe(400)
		expect(
			await chamar(`/processos-caixa/${id}/analise-de-credito`, {
				resultado: 'CONDICIONADO',
				condicao: 'Entrada mínima de R$ 20 mil',
			}),
		).toEqual({ status: 200, body: { etapa: 'CREDITO_NAO_APROVADO' } })
		usuario = correspondente.usuario
		expect(
			(await chamar(`/processos-caixa/${id}/analise-de-credito`, { resultado: 'APROVADO_30' })).status,
		).toBe(422)
		// Encerrado pelo crédito, o correspondente abre outro processo na mesma negociação.
		expect(await abrir({ semCredito: true })).not.toBe(id)
	})
	it('valor recusado volta com o nome do campo, e nunca com o valor: a C04 marca o campo', async () => {
		const id = await abrir()
		const resposta = await chamar(`/processos-caixa/${id}/simulacoes`, {
			...simulacaoComPdf(env.bed, id),
			cotaMaximaPct: '101',
		})
		expect(resposta).toEqual({
			status: 422,
			body: { error: 'SIMULACAO_INVALIDA', campo: 'cotaMaximaPct' },
		})
		expect(
			(
				await chamar(`/processos-caixa/${id}/simulacoes/pdf`, {
					contentType: 'application/pdf',
					tamanhoBytes: 11e6,
				})
			).body,
		).toEqual({ error: 'ARQUIVO_ACIMA_DO_LIMITE', limiteMb: '10' })
	})

	it('o PDF da simulação: a URL de envio e a leitura, com os erros do arquivo', async () => {
		const id = await abrir()
		const inicio = await chamar(`/processos-caixa/${id}/simulacoes/pdf`, {
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
		})
		expect(inicio.status).toBe(201)
		const { chave } = inicio.body as { chave: string }
		expect(await chamar(`/processos-caixa/${id}/simulacoes/pdf/leitura`, { chave })).toEqual({
			status: 409,
			body: { error: 'PDF_NAO_ENVIADO' },
		})
		const deOutro = `simulacao/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`
		expect(await chamar(`/processos-caixa/${id}/simulacoes/pdf/leitura`, { chave: deOutro })).toEqual({
			status: 422,
			body: { error: 'PDF_INVALIDO' },
		})
		expect(
			(
				await chamar(`/processos-caixa/${id}/simulacoes/pdf`, {
					contentType: 'application/pdf',
					tamanhoBytes: 11e6,
				})
			).status,
		).toBe(422)
	})
	/** Review da #188: a unidade de R$ 0 (o cadastro aceitava) não vira 500 na assinatura. */
	it('contrato numa unidade de valor 0: 422 VENDA_INVALIDA, e a negociação não avança', async () => {
		const id = await abrir()
		expect((await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))).status).toBe(201)
		usuario = corretor.usuario
		expect((await chamar(`/processos-caixa/${id}/aceite`, {})).status).toBe(200)
		await assinar(id)
		await chamar(`/processos-caixa/${id}/envio`, {
			protocolo: 'CX-0',
			enviadoEm: '2026-09-18T12:00:00Z',
			banco: 'CAIXA',
		})
		expect((await chamar(`/processos-caixa/${id}/etapa`, {}, 'PATCH')).status).toBe(200)
		const conforme = {
			tipo: 'CONFORMIDADE',
			descricao: 'Em conformidade',
			recebidoEm: '2026-09-18T12:00:00Z',
		}
		expect((await chamar(`/processos-caixa/${id}/retornos`, conforme)).status).toBe(201)
		const u = (await env.us.findById(env.n.unidadeId?.value as string))!
		await env.us.updateMetadata(
			Unidade.restore({
				id: u.id.value,
				empreendimentoId: u.empreendimentoId.value,
				bloco: u.bloco,
				numero: u.numero,
				andar: u.andar,
				planta: u.planta,
				quartos: u.quartos,
				metragem: u.metragem,
				valor: '0.00',
				estado: u.estado,
				motivoBloqueio: u.motivoBloqueio,
			}),
		)

		usuario = corretor.usuario
		expect(await chamar(`/processos-caixa/${id}/contrato-assinado`, {})).toEqual({
			status: 422,
			body: { error: 'VENDA_INVALIDA' },
		})
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})
	it('401/403/404/409/422 mapeiam falhas do fluxo', async () => {
		usuario = undefined
		expect((await chamar('/processos-caixa')).status).toBe(401)
		expect((await chamar('/financiamento?clienteId=' + CLIENTE_ID)).status).toBe(401)
		// a gerente abre no lugar do correspondente desde 21/12; o Financeiro, não
		usuario = { ...gerente.usuario, papel: Papel.FINANCEIRO }
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(403)
		usuario = { ...correspondente.usuario, id: crypto.randomUUID() }
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(404)
		usuario = correspondente.usuario
		const id = await abrir()
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(409)
		expect((await chamar(`/processos-caixa/${crypto.randomUUID()}`)).status).toBe(404)
		expect(
			(
				await chamar(`/processos-caixa/${id}/simulacoes`, {
					...simulacaoComPdf(env.bed, id),
					entrada: '-1.00',
				})
			).status,
		).toBe(422)
		expect((await chamar(`/processos-caixa/${id}/etapa`, {}, 'PATCH')).status).toBe(422)
	})
	it('a query não amplia a fila do correspondente; outro dono não lê o detalhe', async () => {
		const id = await abrir()
		usuario = { ...correspondente.usuario, id: crypto.randomUUID() }
		expect((await chamar('/processos-caixa?correspondenteId=' + correspondente.usuario.id)).body).toEqual({
			processos: [],
		})
		expect((await chamar(`/processos-caixa/${id}`)).status).toBe(404)
		usuario = gerente.usuario
		expect((await chamar(`/processos-caixa/${id}`)).status).toBe(200)
		expect((await chamar('/processos-caixa')).body).toMatchObject({ processos: [{ id }] })
	})
	/**
	 * Hub sem admin: a lista de pendências continua só do corretor da carteira (decisão 11). Resolver, a gerente
	 * resolve no lugar dele desde 21/12 (pedido da Jhulyenne).
	 */
	it('rota de pendências não é capturada por :id; o Gerente não lê a lista, e resolve no lugar', async () => {
		const id = await abrir()
		await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))
		usuario = corretor.usuario
		await chamar(`/processos-caixa/${id}/aceite`, {})
		await assinar(id)
		await chamar(`/processos-caixa/${id}/envio`, {
			protocolo: 'CX-123',
			enviadoEm: new Date(),
			banco: 'CAIXA',
		})
		await chamar(`/processos-caixa/${id}/etapa`, {}, 'PATCH')
		const r = await chamar(`/processos-caixa/${id}/retornos`, {
			tipo: 'INCONFORMIDADE',
			abrePendencia: true,
			descricao: 'Comprovante',
			recebidoEm: new Date(),
		})
		const retornoId = (r.body as { id: string }).id
		usuario = gerente.usuario
		expect((await chamar('/processos-caixa/pendencias')).status).toBe(403)
		usuario = { ...corretor.usuario, id: crypto.randomUUID() }
		expect((await chamar('/processos-caixa/pendencias')).body).toEqual({ pendencias: [] })
		expect((await chamar(`/processos-caixa/${id}/retornos/${retornoId}/resolucao`, {}, 'PATCH')).status).toBe(
			404,
		)
		usuario = gerente.usuario
		expect((await chamar(`/processos-caixa/${id}/retornos/${retornoId}/resolucao`, {}, 'PATCH')).status).toBe(
			200,
		)
		usuario = corretor.usuario
		expect((await chamar(`/processos-caixa/${id}/retornos/${retornoId}/resolucao`, {}, 'PATCH')).status).toBe(
			409,
		)
	})
	/** Decidido na review interna de 24/09: o corretor abre sempre pela sinalização. */
	it('o corretor recebe 409 na abertura direta, com ou sem correspondente; o correspondente abre', async () => {
		const semDono = Negociacao.criar({
			clienteId: crypto.randomUUID(),
			unidadeId: crypto.randomUUID(),
			interesseId: crypto.randomUUID(),
			corretorId: corretor.usuario.id,
			correspondenteId: null,
		})
		await env.ns.save(semDono)
		usuario = corretor.usuario

		for (const negociacaoId of [semDono.id.value, env.n.id.value])
			expect(await chamar('/processos-caixa', { negociacaoId })).toEqual({
				status: 409,
				body: { error: 'USE_A_SINALIZACAO' },
			})

		usuario = correspondente.usuario
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(201)
	})

	it('o corretor abre o processo da negociação dele e baixa o PDF; o de outro corretor é 404, nunca 403', async () => {
		const id = await abrir()
		const { id: simulacaoId } = (
			await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))
		).body as { id: string }
		usuario = corretor.usuario
		const processo = await chamar(`/processos-caixa/${id}`)
		expect(processo.status).toBe(200)
		expect(processo.body).toMatchObject({ simulacaoVigente: { id: simulacaoId, temPdf: true } })
		expect(JSON.stringify(processo.body)).not.toContain('simulacao/')

		const download = await app.request(`/simulacoes/${simulacaoId}/pdf`, { method: 'POST' })
		expect(download.status).toBe(200)
		expect(download.headers.get('content-type')).toBe('application/pdf')
		expect(download.headers.get('content-disposition')).toContain('simulacao-2026-09-20.pdf')

		usuario = { ...corretor.usuario, id: crypto.randomUUID() }
		expect(await chamar(`/processos-caixa/${id}`)).toEqual({
			status: 404,
			body: { error: 'PROCESSO_NAO_ENCONTRADO' },
		})
		expect((await app.request(`/simulacoes/${simulacaoId}/pdf`, { method: 'POST' })).status).toBe(404)
	})

	/**
	 * Task 88 (reunião de 08/10): o corretor registra o assinado subindo o PDF, pelas rotas, e o
	 * correspondente baixa o arquivo para mandar ao banco. Sem o PDF, o corretor recebe 422.
	 */
	it('o corretor sobe o PDF assinado e registra o marco; o correspondente baixa o arquivo', async () => {
		const id = await abrir()
		expect((await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))).status).toBe(201)
		usuario = corretor.usuario
		expect((await chamar(`/processos-caixa/${id}/aceite`, {})).status).toBe(200)
		usuario = correspondente.usuario
		const formulario = await chamar(`/processos-caixa/${id}/formulario/envio`, {
			contentType: 'application/pdf',
			tamanhoBytes: PDF_MINIMO.byteLength,
		})
		const storage = env.bed.resolve<MockDocumentoStorage>(DocumentoStorage)
		const emBranco = (formulario.body as { chave: string }).chave
		storage.enviados.set(emBranco, { bytes: PDF_MINIMO, contentType: 'application/pdf' })
		expect((await chamar(`/processos-caixa/${id}/formulario`, { chave: emBranco })).status).toBe(200)

		usuario = corretor.usuario
		expect(await chamar(`/processos-caixa/${id}/assinado-recebido`, {})).toEqual({
			status: 422,
			body: { error: 'ASSINADO_SEM_ARQUIVO' },
		})
		const envio = await chamar(`/processos-caixa/${id}/assinado/envio`, {
			contentType: 'application/pdf',
			tamanhoBytes: PDF_MINIMO.byteLength,
		})
		expect(envio.status).toBe(201)
		const { chave } = envio.body as { chave: string }
		const assinado = new TextEncoder().encode('%PDF-1.4\n% assinado\n%%EOF')
		storage.enviados.set(chave, { bytes: assinado, contentType: 'application/pdf' })
		expect((await chamar(`/processos-caixa/${id}/assinado-recebido`, { chave })).status).toBe(200)

		usuario = correspondente.usuario
		expect((await chamar(`/processos-caixa/${id}/assinado-recebido`, {})).status).toBe(409)
		const download = await app.request(`/processos-caixa/${id}/assinado/arquivo`, { method: 'POST' })
		expect(download.status).toBe(200)
		expect(download.headers.get('content-type')).toBe('application/pdf')
		expect(new Uint8Array(await download.arrayBuffer())).toEqual(assinado)
	})

	/** Task 66: as três rotas da C04 pelo corretor da negociação; o de outra carteira não acha o processo. */
	it('o corretor da negociação faz a C04 inteira; o de outra carteira recebe 404, o Gerente 403', async () => {
		const id = await abrir()
		usuario = corretor.usuario
		const inicio = await chamar(`/processos-caixa/${id}/simulacoes/pdf`, {
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
		})
		expect(inicio.status).toBe(201)
		const { chave } = inicio.body as { chave: string }
		expect(await chamar(`/processos-caixa/${id}/simulacoes/pdf/leitura`, { chave })).toEqual({
			status: 409,
			body: { error: 'PDF_NAO_ENVIADO' },
		})
		expect((await chamar(`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id))).status).toBe(201)

		usuario = { ...corretor.usuario, id: crypto.randomUUID() }
		for (const [caminho, corpo] of [
			[`/processos-caixa/${id}/simulacoes/pdf`, { contentType: 'application/pdf', tamanhoBytes: 1000 }],
			[`/processos-caixa/${id}/simulacoes/pdf/leitura`, { chave }],
			[`/processos-caixa/${id}/simulacoes`, simulacaoComPdf(env.bed, id)],
		] as const)
			expect(await chamar(caminho, corpo)).toEqual({
				status: 404,
				body: { error: 'PROCESSO_NAO_ENCONTRADO' },
			})

		// a gerente simula no lugar do correspondente desde 21/12; o Financeiro, não
		usuario = { ...gerente.usuario, papel: Papel.FINANCEIRO }
		expect(
			(
				await chamar(`/processos-caixa/${id}/simulacoes/pdf`, {
					contentType: 'application/pdf',
					tamanhoBytes: 1,
				})
			).status,
		).toBe(403)
	})

	it('todos os usecases internos exigem os papéis literais da spec', async () => {
		const permitidos: Record<string, readonly Papel[]> = {
			/** Desde 21/12 (pedido da Jhulyenne), a gerente faz no lugar do corretor e do correspondente. */
			AbrirProcessoCaixa: [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE],
			/** Task 66 (decisão 8 de 29/09): o corretor simula na carteira dele, com as mesmas regras. */
			RegistrarSimulacao: [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE],
			RegistrarEnvioACaixa: [Papel.CORRESPONDENTE, Papel.GERENTE],
			AvancarEtapaBancaria: [Papel.CORRESPONDENTE, Papel.GERENTE],
			RegistrarRetorno: [Papel.CORRESPONDENTE, Papel.GERENTE],
			ResolverPendencia: [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE],
			RegistrarContratoAssinado: [Papel.CORRETOR, Papel.GERENTE],
			RegistrarAceiteDaSimulacao: [Papel.CORRETOR, Papel.GERENTE],
			ListarProcessos: [Papel.CORRESPONDENTE, Papel.GERENTE],
			/** O corretor alcança o processo para ver a simulação e o PDF (Gabriel, 23/09); o Gerente lê tudo. */
			ObterProcesso: [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE],
			ListarPendencias: [Papel.CORRETOR],
			IniciarPdfDaSimulacao: [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE],
			LerPdfDaSimulacao: [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE],
			BaixarPdfDaSimulacao: [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE],
		}
		for (const entry of INSTANCE_REGISTRY.mock) {
			if (!('name' in entry.instance)) continue
			const nome = entry.instance.name
			if (!(nome in permitidos)) continue
			const uc = env.bed.resolve<{
				papeis: readonly Papel[]
				execute: (input: unknown, ctx: unknown) => Promise<unknown>
			}>(entry.token)
			expect(uc.papeis).toEqual(permitidos[nome]!)
			for (const papel of Object.values(Papel))
				if (!permitidos[nome]!.includes(papel))
					expect(
						(await erroDe(uc.execute({}, { usuario: { ...corretor.usuario, papel } }))).message,
					).toContain('NAO_AUTORIZADO')
		}
	})
})

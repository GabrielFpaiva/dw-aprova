import { describe, expect, it } from 'bun:test'
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'
import { criarCliente } from './cliente'
import type { Cofre } from './cofre'
import { criarApi } from './rotasDaApi'
import { Sessao } from './sessao'

/** Com um refresh guardado: as rotas autenticadas renovam (sem rede) e seguem. */
const cofre: Cofre = { ler: async () => 'r1', gravar: async () => {}, apagar: async () => {} }

function apiQueAnota() {
	const pedidos: { url: string; corpo: unknown; metodo: string }[] = []
	const cliente = criarCliente({
		base: 'http://api',
		sessao: new Sessao(cofre, async () => ({ token: 't', refreshToken: 'r2' })),
		fetch: async (url, init) => {
			pedidos.push({
				url: String(url),
				metodo: init?.method ?? 'GET',
				corpo: init?.body ? JSON.parse(String(init.body)) : undefined,
			})
			return new Response('{}', { status: 200 })
		},
	})
	return { api: criarApi(cliente), pedidos }
}

describe('criarApi', () => {
	it('a identificação leva o aceite da versão vigente dos termos', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.identificar('52998224725')
		expect(pedidos[0]).toEqual({
			url: 'http://api/clientes/identificacao',
			metodo: 'POST',
			corpo: { cpf: '52998224725', aceite: { versao: TERMOS_VIGENTES } },
		})
	})

	it('a verificação leva o código do corretor do link: é lá que a API o usa (C1)', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.verificarCodigo({
			desafioId: 'd',
			codigo: '123456',
			cpf: '52998224725',
			codigoCorretor: 'ANA1',
		})
		expect(pedidos[0]?.url).toBe('http://api/clientes/identificacao/codigo')
		expect(pedidos[0]?.corpo).toMatchObject({ codigoCorretor: 'ANA1' })
	})

	it('o caminho com id escapa o id', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.obterEmpreendimento('a/b?c')
		expect(pedidos[0]?.url).toBe('http://api/empreendimentos/a%2Fb%3Fc')
	})

	it('o encerramento vai sem token curto, com o refresh no corpo', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.encerrarSessao('r-velho')
		expect(pedidos[0]).toEqual({
			url: 'http://api/clientes/sessao/encerrar',
			metodo: 'POST',
			corpo: { refreshToken: 'r-velho' },
		})
	})

	it('as leituras da compra e o envio da leva', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.obterNegociacao()
		await api.obterFinanciamento()
		await api.obterInteresse()
		await api.obterMeusDados()
		await api.listarMeusDocumentos()
		await api.iniciarEnvioDaLeva({
			tipo: 'EXTRATO_BANCARIO',
			nomeArquivo: 'e.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1,
		})
		await api.confirmarEnvioDaLeva('d 1')
		expect(pedidos.map(p => `${p.metodo} ${p.url}`)).toEqual([
			'GET http://api/negociacao',
			'GET http://api/financiamento',
			'GET http://api/interesse',
			'GET http://api/cliente',
			'GET http://api/meus-documentos',
			'POST http://api/meus-documentos',
			'POST http://api/meus-documentos/d%201/confirmar',
		])
	})

	it('o pedido de exclusão da conta é POST, e a leitura GET, na mesma rota', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.pedirExclusaoDaConta()
		await api.obterMeuPedidoDeExclusao()
		expect(pedidos.map(p => `${p.metodo} ${p.url}`)).toEqual([
			'POST http://api/titular/eliminacao',
			'GET http://api/titular/eliminacao',
		])
	})

	it('o aparelho vai com a plataforma de quem registra; a remoção é POST', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.registrarDispositivo('tk', 'ANDROID')
		await api.registrarDispositivo('tw', 'WEB')
		await api.removerDispositivo('tk')
		expect(pedidos).toEqual([
			{ url: 'http://api/dispositivos', metodo: 'POST', corpo: { token: 'tk', plataforma: 'ANDROID' } },
			{ url: 'http://api/dispositivos', metodo: 'POST', corpo: { token: 'tw', plataforma: 'WEB' } },
			{ url: 'http://api/dispositivos/remocao', metodo: 'POST', corpo: { token: 'tk' } },
		])
	})

	it('a vitrine é pública', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.vitrine()
		expect(pedidos[0]?.url).toBe('http://api/vitrine/empreendimentos')
	})

	it('a identidade vai por POST em /identidade com o aceite do rosto na versão vigente dos termos (R6)', async () => {
		const { api, pedidos } = apiQueAnota()
		const corpo = {
			resultado: 'CONFIRMADO' as const,
			scores: { similaridade: 0.61, antispoof: 0.8, liveness: 0.99 },
			frente: 'QUJD',
			verso: 'REVG',
		}
		await api.registrarIdentidade(corpo)
		expect(pedidos).toEqual([
			{
				url: 'http://api/identidade',
				metodo: 'POST',
				corpo: { consentimento: { versao: TERMOS_VIGENTES }, ...corpo },
			},
		])
	})

	it('o estado civil vai por PUT em /cliente/estado-civil (task 106, D)', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.declararEstadoCivil({ estadoCivil: 'CASADO' })
		expect(pedidos).toEqual([
			{ url: 'http://api/cliente/estado-civil', metodo: 'PUT', corpo: { estadoCivil: 'CASADO' } },
		])
	})

	it('a pré-aprovação: a renda, o documento da entrada pelo tipo, a análise e a conta (frente 4)', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.informarRenda({ tipo: 'FORMAL' })
		await api.iniciarDocumento({
			tipo: 'EXTRATO_BANCARIO',
			nomeArquivo: 'extrato.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 10,
		})
		await api.confirmarDocumento('a/b')
		await api.enviarParaAnalise()
		await api.informarContatoDaJornada({ nome: 'Maria', whatsapp: '83998761234' })
		await api.criarConta()
		expect(pedidos).toEqual([
			{ url: 'http://api/jornada/renda', metodo: 'POST', corpo: { tipo: 'FORMAL' } },
			{
				url: 'http://api/documentos/onboarding',
				metodo: 'POST',
				corpo: {
					tipo: 'EXTRATO_BANCARIO',
					nomeArquivo: 'extrato.pdf',
					contentType: 'application/pdf',
					tamanhoBytes: 10,
				},
			},
			{ url: 'http://api/documentos/onboarding/a%2Fb/confirmar', metodo: 'POST', corpo: {} },
			{ url: 'http://api/jornada/analise', metodo: 'POST', corpo: {} },
			{
				url: 'http://api/jornada/contato',
				metodo: 'POST',
				corpo: { nome: 'Maria', whatsapp: '83998761234' },
			},
			{ url: 'http://api/jornada/conta', metodo: 'POST', corpo: {} },
		])
	})
})

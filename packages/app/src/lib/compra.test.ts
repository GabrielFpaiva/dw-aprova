import { describe, expect, it } from 'bun:test'
import { SituacaoNoApp } from '../../../api/src/financiamento/enums'
import { EtapaNegociacao } from '../../../api/src/negociacao/enums/EtapaNegociacao'
import { ErroDaApi } from '../api/erros'
import type { MeuFinanciamento, MinhaNegociacao } from '../api/tipos'
import { acaoDoErro } from '../telas/acaoDoErro'
import { diaEMes, erroDaMinhaCompra, lerMinhaCompra, linhaDoTempo } from './compra'

const negociacao = (etapa: MinhaNegociacao['etapa']): MinhaNegociacao => ({
	id: 'n1',
	etapa,
	empreendimentoId: 'e1',
	preferenciaAndar: 'TERREO',
	unidadeId: null,
	bloco: null,
	numero: null,
	valor: '189000.00',
	corretor: { primeiroNome: 'Ana', whatsapp: '83999124477' },
	atualizadoEm: '2026-10-18T12:00:00.000Z',
})
const financiamento = (situacao: string): MeuFinanciamento => ({
	situacao,
	valorUnidade: null,
	entrada: null,
	parcelaEstimada: null,
	atualizadoEm: '2026-10-18T12:00:00.000Z',
})
const linha = (etapa: MinhaNegociacao['etapa'], situacao: string | null, faltam = 0) =>
	linhaDoTempo({
		negociacao: negociacao(etapa),
		financiamento: situacao ? financiamento(situacao) : null,
		documentos: Array.from({ length: faltam }, () => ({
			tipo: 'EXTRATO_BANCARIO',
			situacao: 'FALTA' as const,
			documentoId: null,
			enviaPeloApp: true,
		})),
	})

describe('linhaDoTempo', () => {
	it('cobre toda situação do financiamento e toda etapa da negociação, sem nunca dizer "aprovado"', () => {
		const situacoes = [null, ...Object.values(SituacaoNoApp)]
		const etapas = Object.values(EtapaNegociacao).filter(e => e !== EtapaNegociacao.CANCELADA)
		for (const s of situacoes)
			for (const e of etapas) {
				const etapasDaLinha = linha(e, s)
				expect(etapasDaLinha.map(x => x.titulo)).toEqual([
					'Interesse enviado',
					'Documentos',
					'Análise do financiamento',
					'Assinatura',
					'Contrato assinado',
					'Imóvel entregue',
				])
				expect(JSON.stringify(etapasDaLinha)).not.toMatch(/aprovad/i)
			}
	})

	it('inconformidade é "Em análise"; conformidade, "Análise concluída, falta assinar" (decisão 3)', () => {
		expect(linha('FINANCIAMENTO_EM_ANDAMENTO', 'INCONFORME')[2]).toEqual({
			titulo: 'Análise do financiamento',
			detalhe: 'Em análise',
			estado: 'atual',
		})
		expect(linha('FINANCIAMENTO_EM_ANDAMENTO', 'CONFORME')[3]).toEqual({
			titulo: 'Assinatura',
			detalhe: 'Análise concluída, falta assinar',
			estado: 'atual',
		})
	})

	it('o formulário para assinar está com o cliente', () => {
		expect(linha('FINANCIAMENTO_EM_ANDAMENTO', 'AGUARDANDO_ASSINATURA')[3]).toEqual({
			titulo: 'Assinatura',
			detalhe: 'O formulário está com você para assinar',
			estado: 'atual',
		})
	})

	it('sem processo: a análise ainda não começou', () => {
		expect(linha('INICIADA', null)[2]).toEqual({
			titulo: 'Análise do financiamento',
			detalhe: 'Ainda não começou',
			estado: 'futuro',
		})
	})

	it('situação que o app não conhece (API à frente): "Em análise", nunca em branco', () => {
		expect(linha('FINANCIAMENTO_EM_ANDAMENTO', 'ALGO_NOVO')[2]?.detalhe).toBe('Em análise')
	})

	it('os documentos que faltam', () => {
		expect(linha('INICIADA', null, 1)[1]).toEqual({
			titulo: 'Documentos',
			detalhe: 'Falta 1',
			estado: 'atual',
		})
		expect(linha('INICIADA', null, 2)[1]?.detalhe).toBe('Faltam 2')
		expect(linha('INICIADA', null, 0)[1]).toEqual({
			titulo: 'Documentos',
			detalhe: 'Em dia',
			estado: 'feito',
		})
	})

	/** I9 da revisão: com negociação, o interesse virou `CONVERTIDO`, e a data dele não vem do `/interesse`. */
	it('o interesse enviado, com negociação, fica sem data', () => {
		expect(linha('INICIADA', null)[0]).toEqual({
			titulo: 'Interesse enviado',
			detalhe: null,
			estado: 'feito',
		})
	})

	it('contrato assinado e imóvel entregue', () => {
		expect(
			linha('CONTRATO_ASSINADO', 'CONFORME')
				.slice(3)
				.map(e => e.estado),
		).toEqual(['feito', 'feito', 'atual'])
		expect(
			linha('IMOVEL_ENTREGUE', 'CONFORME')
				.slice(3)
				.map(e => e.estado),
		).toEqual(['feito', 'feito', 'feito'])
	})
})

describe('lerMinhaCompra', () => {
	const naoAchou = (codigo: string) => () => Promise.reject(new ErroDaApi(404, codigo))
	const interesse = {
		empreendimentoId: 'e1',
		empreendimentoNome: 'Residencial Jardim Sul',
		bairro: 'Mangabeira',
		enviadoEm: '2026-10-18T12:00:00.000Z',
	}

	it('sem negociação e sem interesse: vazia', async () => {
		const api = {
			obterNegociacao: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'),
			obterInteresse: naoAchou('INTERESSE_NAO_ENCONTRADO'),
		}
		expect(await lerMinhaCompra(api as never)).toEqual({ tipo: 'vazia' })
	})

	it('sem negociação, com interesse: interesse, com a capa do prédio (19.1)', async () => {
		const api = {
			obterNegociacao: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'),
			obterInteresse: async () => interesse,
			obterEmpreendimento: async (id: string) => ({
				empreendimento: { id, galeria: ['https://cdn/capa.jpg', 'https://cdn/2.jpg'] },
			}),
		}
		expect(await lerMinhaCompra(api as never)).toEqual({
			tipo: 'interesse',
			interesse,
			foto: 'https://cdn/capa.jpg',
		})
	})

	it('o prédio do interesse sem foto ou fora do catálogo: a tela vai sem foto, sem erro', async () => {
		for (const obterEmpreendimento of [
			async () => ({ empreendimento: { galeria: [] } }),
			naoAchou('EMPREENDIMENTO_NAO_ENCONTRADO'),
			// a foto é enfeite: a leitura dela que falha não derruba a 19.1 (revisar-pr §3, leitura opcional)
			() => Promise.reject(new ErroDaApi(500, 'ERRO_INESPERADO')),
		]) {
			const api = {
				obterNegociacao: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'),
				obterInteresse: async () => interesse,
				obterEmpreendimento,
			}
			expect(await lerMinhaCompra(api as never)).toEqual({ tipo: 'interesse', interesse, foto: null })
		}
	})

	it('com negociação: o financiamento que não começou e a lista vazia viram nulo e vazio, e o /interesse não é lido (I9)', async () => {
		let leuInteresse = false
		const api = {
			obterNegociacao: async () => negociacao('INICIADA'),
			obterFinanciamento: naoAchou('PROCESSO_NAO_ENCONTRADO'),
			listarMeusDocumentos: async () => ({ itens: [] }),
			obterInteresse: async () => {
				leuInteresse = true
				return interesse
			},
			obterEmpreendimento: async () => ({
				empreendimento: {
					nome: 'Residencial Jardim Sul',
					endereco: { bairro: 'Mangabeira' },
					galeria: ['https://cdn/capa.jpg'],
				},
			}),
		}
		expect(await lerMinhaCompra(api as never)).toMatchObject({
			tipo: 'negociacao',
			financiamento: null,
			documentos: [],
			empreendimento: { nome: 'Residencial Jardim Sul', bairro: 'Mangabeira', foto: 'https://cdn/capa.jpg' },
		})
		expect(leuInteresse).toBe(false)
	})

	/** D-14: a API nova não dá 404 na lista; a negociação cancelada no meio da leitura volta como consulta da pré-aprovação. */
	it('a lista que volta como consulta (a negociação cancelou no meio): não entra nos documentos da negociação', async () => {
		const api = {
			obterNegociacao: async () => negociacao('INICIADA'),
			obterFinanciamento: naoAchou('PROCESSO_NAO_ENCONTRADO'),
			listarMeusDocumentos: async () => ({
				itens: [{ tipo: 'RG_CPF', situacao: 'FALTA', documentoId: null, enviaPeloApp: false }],
				consulta: true,
			}),
			obterEmpreendimento: async () => null,
		}
		expect(await lerMinhaCompra(api as never)).toMatchObject({ tipo: 'negociacao', documentos: [] })
	})

	/** API de antes: a lista não traz a chave `consulta`, e com a negociação ativa os itens ficam. */
	it('a lista sem a chave `consulta` (API de antes): os documentos da negociação ficam', async () => {
		const item = { tipo: 'RG_CPF', situacao: 'EM_REVISAO', documentoId: 'd1', enviaPeloApp: true }
		const api = {
			obterNegociacao: async () => negociacao('INICIADA'),
			obterFinanciamento: naoAchou('PROCESSO_NAO_ENCONTRADO'),
			listarMeusDocumentos: async () => ({ itens: [item] }),
			obterEmpreendimento: async () => null,
		}
		expect(await lerMinhaCompra(api as never)).toMatchObject({ tipo: 'negociacao', documentos: [item] })
	})

	it('o prédio que saiu do catálogo, ou cuja leitura falhou: "Seu imóvel", sem erro', async () => {
		for (const obterEmpreendimento of [
			naoAchou('EMPREENDIMENTO_NAO_ENCONTRADO'),
			() => Promise.reject(new ErroDaApi(500, 'ERRO_INESPERADO')),
		]) {
			const api = {
				obterNegociacao: async () => negociacao('INICIADA'),
				obterFinanciamento: naoAchou('PROCESSO_NAO_ENCONTRADO'),
				listarMeusDocumentos: async () => ({ itens: [] }),
				obterEmpreendimento,
			}
			expect(await lerMinhaCompra(api as never)).toMatchObject({ tipo: 'negociacao', empreendimento: null })
		}
	})

	/** Review da #302: o enfeite engole a falha comum, nunca a sessão que caiu (o `queryCache` leva à abertura). */
	it('a sessão que caiu na leitura do prédio sobe, e não vira "Seu imóvel"', async () => {
		const api = {
			obterNegociacao: async () => negociacao('INICIADA'),
			obterFinanciamento: naoAchou('PROCESSO_NAO_ENCONTRADO'),
			listarMeusDocumentos: async () => ({ itens: [] }),
			obterEmpreendimento: () => Promise.reject(new ErroDaApi(401, 'SESSAO_INVALIDA')),
		}
		await expect(lerMinhaCompra(api as never)).rejects.toThrow('SESSAO_INVALIDA')
	})

	it('o erro da leitura que mandaria a outros imóveis vira "Tentar de novo" na Minha compra', () => {
		const traduzido = erroDaMinhaCompra(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))
		expect(acaoDoErro(traduzido).tipo).toBe('tentar')
		const outro = new ErroDaApi(401, 'SESSAO_INVALIDA')
		expect(erroDaMinhaCompra(outro)).toBe(outro)
	})

	it('a negociação cancelada (inalcançável) é como não ter', async () => {
		const api = {
			obterNegociacao: async () => negociacao('CANCELADA'),
			obterInteresse: naoAchou('INTERESSE_NAO_ENCONTRADO'),
		}
		expect(await lerMinhaCompra(api as never)).toEqual({ tipo: 'vazia' })
	})

	it('outro erro sobe (a tela de erro da rota decide)', async () => {
		const api = { obterNegociacao: () => Promise.reject(new ErroDaApi(500, 'X')) }
		await expect(lerMinhaCompra(api as never)).rejects.toThrow('X')
	})
})

describe('diaEMes', () => {
	it('no fuso de João Pessoa', () => {
		expect(diaEMes('2026-10-19T02:00:00.000Z')).toBe('18/10')
	})
})

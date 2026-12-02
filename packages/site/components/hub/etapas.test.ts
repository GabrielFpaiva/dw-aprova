import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { situacaoNaFila } from './correspondente/situacoes'
import { ESTADO as ESTADO_DO_CORRETOR } from './corretor/Leads'
import {
	ETAPA_BANCARIA,
	ETAPA_CLIENTE,
	etapaBancaria,
	etapaDoCliente,
	rotuloNoCabecalho,
	SITUACAO_NEGOCIACAO,
	situacaoDaNegociacao,
} from './etapas'
import { ESTADO as ESTADO_DO_GERENTE } from './gerente/Leads'

/**
 * Task 41: o cliente com o imóvel entregue ganhou etapa própria na API. Site e API sobem separados, e a
 * etapa que o site ainda não conhece não pode derrubar a A03, a A04 e a B16 (`undefined.rotulo`).
 */
describe('hub · a etapa comercial do cliente', () => {
	it('o imóvel entregue tem o mesmo selo do entregue da negociação', () => {
		expect(ETAPA_CLIENTE.IMOVEL_ENTREGUE).toEqual({ rotulo: 'Imóvel entregue', tom: 'green' })
		expect(ETAPA_CLIENTE.IMOVEL_ENTREGUE).toEqual(SITUACAO_NEGOCIACAO.ENTREGUE)
		expect(etapaDoCliente('IMOVEL_ENTREGUE')).toEqual(ETAPA_CLIENTE.IMOVEL_ENTREGUE)
	})

	it('a etapa que o site não conhece vira um selo neutro, e não quebra a tela', () => {
		expect(etapaDoCliente('ETAPA_NOVA')).toEqual({ rotulo: 'Etapa nova', tom: 'neutro' })
	})

	/** A lista da API (`ETAPAS_COMERCIAIS`), lida do arquivo dela: site e API não se importam. */
	it('o site tem selo para toda etapa comercial da API', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'hub', 'repositories', 'LeiturasDoHub.ts'),
			'utf8',
		)
		const bloco = /export const ETAPAS_COMERCIAIS = \[([\s\S]*?)\] as const/.exec(fonte)?.[1] ?? ''
		const daApi = [...bloco.matchAll(/'([A-Z_]+)'/g)].map(([, etapa]) => etapa)
		expect(daApi).toContain('IMOVEL_ENTREGUE')
		expect(Object.keys(ETAPA_CLIENTE).sort()).toEqual([...daApi].sort())
	})
})

describe('hub · rótulo da etapa no cabeçalho de detalhe', () => {
	/** O pen escreve "Financiamento" nas listas (A03, A05, B04) e o nome longo nos cabeçalhos (A04, B08). */
	it('no cabeçalho, o financiamento ganha o nome longo, com o mesmo tom', () => {
		expect(rotuloNoCabecalho('FINANCIAMENTO', SITUACAO_NEGOCIACAO.FINANCIAMENTO)).toEqual({
			rotulo: 'Financiamento em andamento',
			tom: 'info',
		})
		expect(rotuloNoCabecalho('FINANCIAMENTO', ETAPA_CLIENTE.FINANCIAMENTO).rotulo).toBe(
			'Financiamento em andamento',
		)
	})
	it('as outras etapas ficam como nas listas, e as listas não mudam', () => {
		expect(rotuloNoCabecalho('CONTRATO_ASSINADO', SITUACAO_NEGOCIACAO.CONTRATO_ASSINADO)).toBe(
			SITUACAO_NEGOCIACAO.CONTRATO_ASSINADO,
		)
		expect(SITUACAO_NEGOCIACAO.FINANCIAMENTO.rotulo).toBe('Financiamento')
	})
})

/**
 * Anexo B, item 52: o mesmo estado do interesse tinha três nomes — "Visita marcada" na B10, "Visita
 * agendada" na jornada da D05/A06 e na carteira. Um mapa só (`ETAPA_DO_INTERESSE`), com o nome que o
 * pen usa na maioria das telas, e as outras leituras derivadas dele.
 */
describe('hub · um nome por estado do interesse', () => {
	it('a B10, a jornada e a carteira dizem o mesmo nome', async () => {
		const { ETAPA_DO_INTERESSE } = await import('./etapas')
		const { SITUACAO_DO_INTERESSE } = await import('./corretor/Interesses')
		const { TITULO_DO_PASSO } = await import('./gerente/conectadas/jornada')
		const pares: [string, string, string | undefined][] = [
			['RECEBIDO', SITUACAO_DO_INTERESSE.AGUARDANDO_CONTATO.rotulo, TITULO_DO_PASSO.INTERESSE_RECEBIDO],
			['CONTATO_REALIZADO', SITUACAO_DO_INTERESSE.CONTATO_FEITO.rotulo, TITULO_DO_PASSO.CONTATO_REALIZADO],
			['VISITA_AGENDADA', SITUACAO_DO_INTERESSE.VISITA_MARCADA.rotulo, TITULO_DO_PASSO.VISITA_AGENDADA],
			['UNIDADE_ESCOLHIDA', SITUACAO_DO_INTERESSE.CLIENTE_ESCOLHEU.rotulo, TITULO_DO_PASSO.UNIDADE_ESCOLHIDA],
		]
		for (const [estado, naB10, naJornada] of pares) {
			const nome = ETAPA_DO_INTERESSE[estado as keyof typeof ETAPA_DO_INTERESSE].rotulo
			expect(naB10).toBe(nome)
			expect(naJornada).toBe(nome)
		}
		expect(ETAPA_CLIENTE.INTERESSE_RECEBIDO.rotulo).toBe(ETAPA_DO_INTERESSE.RECEBIDO.rotulo)
		expect(ETAPA_CLIENTE.VISITA_AGENDADA.rotulo).toBe(ETAPA_DO_INTERESSE.VISITA_AGENDADA.rotulo)
		expect(ETAPA_CLIENTE.UNIDADE_ESCOLHIDA.rotulo).toBe(ETAPA_DO_INTERESSE.UNIDADE_ESCOLHIDA.rotulo)
		expect(ETAPA_DO_INTERESSE.VISITA_AGENDADA.rotulo).toBe('Visita agendada')
	})
})

/**
 * Review da #185: site e API sobem separados. Um valor que a API passou a mandar antes de o site o
 * conhecer (a C01 de antes recebendo `ANALISAR_CREDITO`) derrubava a tela com `undefined.tom`.
 */
describe('hub · selo de um valor que o site ainda não conhece', () => {
	it('é neutro, com o valor legível, e o conhecido segue o mapa', () => {
		expect(situacaoNaFila('ESPERAR_O_BANCO')).toEqual({ rotulo: 'Esperar o banco', tom: 'neutro' })
		expect(etapaBancaria('ETAPA_NOVA')).toEqual({ rotulo: 'Etapa nova', tom: 'neutro' })
		expect(situacaoDaNegociacao('OUTRA')).toEqual({ rotulo: 'Outra', tom: 'neutro' })
		expect(etapaBancaria('CREDITO_NAO_APROVADO')).toBe(ETAPA_BANCARIA.CREDITO_NAO_APROVADO)
		expect(situacaoDaNegociacao('CONFORME')).toBe(SITUACAO_NEGOCIACAO.CONFORME)
		expect(situacaoNaFila('ANALISAR_CREDITO').rotulo).toBe('Analisar crédito')
	})
})

/**
 * C-16 e D-10: o tom de cada etapa do cliente e de cada estado do lead segue o mapa de cores das listas.
 * Vermelho só para a urgência (não conforme; o "vencendo o prazo" é selo à parte); âmbar espera alguém;
 * verde deu certo; azul é o novo; cinza, o resto.
 */
describe('hub · mapa de cores das listas (D-10)', () => {
	const tons = (mapa: Record<string, { tom: string }>) =>
		Object.fromEntries(Object.entries(mapa).map(([chave, selo]) => [chave, selo.tom]))

	it('todos os tons seguem o mapa da D-10', () => {
		expect(tons(ETAPA_CLIENTE)).toEqual({
			SEM_NEGOCIACAO: 'neutro',
			INTERESSE_RECEBIDO: 'neutro',
			VISITA_AGENDADA: 'warn',
			UNIDADE_ESCOLHIDA: 'neutro',
			NEGOCIACAO_INICIADA: 'warn',
			FINANCIAMENTO: 'warn',
			INCONFORME: 'danger',
			CONFORME: 'green',
			CONTRATO_ASSINADO: 'green',
			IMOVEL_ENTREGUE: 'green',
		})
		expect(tons(ESTADO_DO_GERENTE)).toEqual({
			NOVO: 'info',
			CONTATO_PENDENTE: 'warn',
			CONTATO_REALIZADO: 'warn',
			EM_AVALIACAO: 'warn',
			RECUPERADO: 'green',
		})
		expect(tons(ESTADO_DO_CORRETOR)).toEqual({
			NOVO: 'info',
			CONTATO_PENDENTE: 'warn',
			CONTATO_REALIZADO: 'warn',
			EM_AVALIACAO: 'warn',
			RECUPERADO: 'green',
			SEM_POSSIBILIDADE: 'neutro',
		})
	})
})

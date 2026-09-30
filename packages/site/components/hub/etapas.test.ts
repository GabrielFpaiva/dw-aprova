import { describe, expect, it } from 'bun:test'
import { ETAPA_CLIENTE, rotuloNoCabecalho, SITUACAO_NEGOCIACAO } from './etapas'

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

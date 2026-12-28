import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ALERTAS, alertaDo, TIPOS_DA_G04, tipoNaG04Do } from './alertas'

describe('hub · G04', () => {
	/** Espelha `TIPOS_COM_PREFERENCIA` da API; um tipo novo lá sem rótulo aqui sumiria da tela. */
	it('todo tipo configurável tem rótulo', () => {
		for (const tipo of TIPOS_DA_G04) expect(ALERTAS[tipo]?.titulo).toBeTruthy()
	})
	it('os rótulos novos: a pendência (1B) e a solicitação só de liberação (1A)', () => {
		expect(ALERTAS.PENDENCIA_DO_CORRESPONDENTE.detalhe).toBe(
			'O correspondente ou o banco pediu correção e a tarefa é sua',
		)
		// task 106.5 (E-3b): o mesmo tipo avisa a pré-análise que ficou sem correspondente
		expect(ALERTAS.SOLICITACAO_ADMINISTRATIVA.detalhe).toBe(
			'Pedido de acesso esperando decisão, ou pré-análise sem correspondente para atribuir',
		)
	})
})

describe('hub · G04 com a fase 1D', () => {
	/** A 1D criou o aviso ao correspondente quando a sinalização atribui o processo a ele. */
	it('tem o processo atribuído, depois dos da 1A', () => {
		expect(TIPOS_DA_G04.at(-11)).toBe('PROCESSO_ATRIBUIDO') // +5 com a CONVERSA_PARA_A_EQUIPE (130.5), a ACAO_DA_GERENTE (#441) e os três da distribuição (#439)
		expect(ALERTAS.PROCESSO_ATRIBUIDO).toEqual({
			titulo: 'Processo atribuído',
			detalhe: 'Um processo novo ficou com você',
		})
	})
})

describe('hub · G04 com a simulação por PDF', () => {
	/** O corretor é avisado de cada simulação registrada; desligável como os outros. */
	it('tem a simulação pronta, antes do lead enviado e do follow-up, como o enum da API', () => {
		expect(TIPOS_DA_G04.at(-10)).toBe('SIMULACAO_PRONTA') // +5 com a CONVERSA_PARA_A_EQUIPE (130.5), a ACAO_DA_GERENTE (#441) e os três da distribuição (#439)
		expect(ALERTAS.SIMULACAO_PRONTA).toEqual({
			titulo: 'Simulação pronta',
			detalhe: 'O correspondente registrou a simulação de um cliente seu',
		})
	})
})

describe('hub · G04 com o envio do lead (task 63)', () => {
	it('tem o lead enviado, antes do follow-up, como o enum da API', () => {
		expect(TIPOS_DA_G04.at(-9)).toBe('LEAD_ENVIADO') // +5 com a CONVERSA_PARA_A_EQUIPE (130.5), a ACAO_DA_GERENTE (#441) e os três da distribuição (#439)
		expect(ALERTAS.LEAD_ENVIADO).toEqual({
			titulo: 'Lead enviado',
			detalhe:
				'O Gerente enviou um lead para você aceitar em 5 minutos; sempre na hora, mesmo com o resumo diário',
		})
	})
})

describe('hub · G04: o que cada papel recebe (review da #189)', () => {
	it('o lead enviado aparece para o corretor e para a gerente, que recebe envio de outra (task 118)', () => {
		expect(tipoNaG04Do('LEAD_ENVIADO', 'CORRETOR')).toBe(true)
		expect(tipoNaG04Do('LEAD_ENVIADO', 'GERENTE')).toBe(true)
		expect(tipoNaG04Do('LEAD_ENVIADO', 'CORRESPONDENTE')).toBe(false)
		expect(tipoNaG04Do('LEAD_ENVIADO', undefined)).toBe(false)
	})

	/** Review do merge da #191: o follow-up vai ao corretor dono, ou ao Gerente quando não há corretor. */
	it('o follow-up só aparece para o corretor e o Gerente', () => {
		expect(tipoNaG04Do('FOLLOW_UP', 'CORRETOR')).toBe(true)
		expect(tipoNaG04Do('FOLLOW_UP', 'GERENTE')).toBe(true)
		expect(tipoNaG04Do('FOLLOW_UP', 'CORRESPONDENTE')).toBe(false)
		expect(tipoNaG04Do('FOLLOW_UP', 'FINANCEIRO')).toBe(false)
	})

	it('os outros tipos seguem para todos', () => {
		expect(tipoNaG04Do('INTERESSE_NOVO', 'GERENTE')).toBe(true)
		expect(tipoNaG04Do('PROCESSO_ATRIBUIDO', 'CORRESPONDENTE')).toBe(true)
		expect(tipoNaG04Do('UM_TIPO_NOVO_DA_API', 'GERENTE')).toBe(true)
	})
})

describe('hub · G04 com a análise de crédito (task 65)', () => {
	/** Review da #185: o tipo da consulta ao bureau passou a levar o resultado da análise de crédito. */
	it('a "Consulta de crédito" diz que leva o resultado da análise', () => {
		expect(ALERTAS.CONSULTA_DE_CREDITO.titulo).toBe('Consulta de crédito')
		expect(ALERTAS.CONSULTA_DE_CREDITO.detalhe).toContain('análise de crédito')
	})
})

describe('hub · G04 com o follow-up mensal (task 71)', () => {
	it('tem o follow-up, no fim, como o enum da API', () => {
		// depois dele só o formulário liberado (task 03), que veio depois no enum
		expect(TIPOS_DA_G04.at(-8)).toBe('FOLLOW_UP') // +5 com a CONVERSA_PARA_A_EQUIPE (130.5), a ACAO_DA_GERENTE (#441) e os três da distribuição (#439)
		expect(ALERTAS.FOLLOW_UP.titulo).toBe('Follow-up mensal')
	})

	it('tem o formulário liberado (task 03), no fim, só para corretor e Gerente', () => {
		expect(TIPOS_DA_G04.at(-7)).toBe('FORMULARIO_LIBERADO') // +5 com a CONVERSA_PARA_A_EQUIPE (130.5), a ACAO_DA_GERENTE (#441) e os três da distribuição (#439)
		expect(tipoNaG04Do('FORMULARIO_LIBERADO', 'CORRETOR')).toBe(true)
		expect(tipoNaG04Do('FORMULARIO_LIBERADO', 'CORRESPONDENTE')).toBe(false)
	})

	/** Task 98: a carteira de outro corretor que o Gerente passou; só o corretor a recebe. */
	it('tem a carteira recebida, no fim, só para o corretor', () => {
		expect(TIPOS_DA_G04.at(-6)).toBe('CARTEIRA_RECEBIDA') // +5 com a CONVERSA_PARA_A_EQUIPE (130.5), a ACAO_DA_GERENTE (#441) e os três da distribuição (#439)
		expect(ALERTAS.CARTEIRA_RECEBIDA.titulo).toBe('Carteira recebida')
		expect(tipoNaG04Do('CARTEIRA_RECEBIDA', 'CORRETOR')).toBe(true)
		expect(tipoNaG04Do('CARTEIRA_RECEBIDA', 'GERENTE')).toBe(false)
		expect(tipoNaG04Do('CARTEIRA_RECEBIDA', 'CORRESPONDENTE')).toBe(false)
	})

	/** Pedido da Jhulyenne (21/12): a gerente fez no lugar, ou avançou ou voltou; vai ao corretor e ao correspondente. */
	it('tem a ação da gerente, antes dos da distribuição, para o corretor e o correspondente', () => {
		expect(TIPOS_DA_G04.at(-5)).toBe('ACAO_DA_GERENTE')
		expect(ALERTAS.ACAO_DA_GERENTE.titulo).toBe('Ação da gerente')
		expect(tipoNaG04Do('ACAO_DA_GERENTE', 'CORRETOR')).toBe(true)
		expect(tipoNaG04Do('ACAO_DA_GERENTE', 'CORRESPONDENTE')).toBe(true)
		expect(tipoNaG04Do('ACAO_DA_GERENTE', 'GERENTE')).toBe(false)
	})

	/** A distribuição automática: a cobrança ao corretor e à gerente; a devolução, só à gerente; a saída, ao corretor. */
	it('tem os avisos da distribuição automática, no fim, para quem os recebe', () => {
		expect(TIPOS_DA_G04.slice(-4, -1)).toEqual(['LEAD_SEM_CONTATO', 'LEAD_DEVOLVIDO', 'DISTRIBUICAO_PAUSADA'])
		expect(tipoNaG04Do('DISTRIBUICAO_PAUSADA', 'CORRETOR')).toBe(true)
		expect(tipoNaG04Do('DISTRIBUICAO_PAUSADA', 'GERENTE')).toBe(false)
		expect(tipoNaG04Do('LEAD_SEM_CONTATO', 'CORRETOR')).toBe(true)
		expect(tipoNaG04Do('LEAD_SEM_CONTATO', 'GERENTE')).toBe(true)
		expect(tipoNaG04Do('LEAD_SEM_CONTATO', 'CORRESPONDENTE')).toBe(false)
		expect(tipoNaG04Do('LEAD_DEVOLVIDO', 'GERENTE')).toBe(true)
		expect(tipoNaG04Do('LEAD_DEVOLVIDO', 'CORRETOR')).toBe(false)
	})

	it('tem a conversa que a Duda passou, por último, só para a gerente (130.5)', () => {
		expect(TIPOS_DA_G04.at(-1)).toBe('CONVERSA_PARA_A_EQUIPE')
		expect(tipoNaG04Do('CONVERSA_PARA_A_EQUIPE', 'GERENTE')).toBe(true)
		expect(tipoNaG04Do('CONVERSA_PARA_A_EQUIPE', 'CORRETOR')).toBe(false)
	})

	/** Todo tipo desligável da API está na G04: o que faltasse aqui não teria interruptor. */
	it('todo tipo da API, menos o obrigatório da LGPD, tem linha na G04', () => {
		const fonte = readFileSync(
			join(
				import.meta.dir,
				'..',
				'..',
				'..',
				'api',
				'src',
				'shared',
				'db',
				'drizzle',
				'schema',
				'notificacao.ts',
			),
			'utf-8',
		)
		const enumDaApi = fonte.slice(fonte.indexOf("pgEnum('tipo_notificacao'"), fonte.indexOf('])'))
		const daApi = [...enumDaApi.matchAll(/^\t'([A-Z_]+)',/gm)].map(m => m[1] as string)
		expect(daApi).toContain('FOLLOW_UP')
		expect(([...TIPOS_DA_G04] as string[]).sort()).toEqual(daApi.filter(t => t !== 'AVISO_LGPD').sort())
	})
})

describe('hub · G04 com o financeiro (task 69)', () => {
	/** Review da #190: a conformidade que abre o financeiro avisa também quem o registra, pelo mesmo tipo. */
	it('a "Conformidade" diz que avisa quem registra o financeiro', () => {
		expect(ALERTAS.RETORNO_DA_CAIXA.titulo).toBe('Conformidade')
		expect(ALERTAS.RETORNO_DA_CAIXA.detalhe).toContain('para quem registra o financeiro')
	})
})

/**
 * Review da #250: o "Venda mantida" (task 35) chega ao corretor com o tipo `DESISTENCIA_AVISADA`. Na G04 dele,
 * a linha dizia o aviso do corretor ao Gerente, e quem a desligasse achando que não era com ele perdia o
 * "Venda mantida". O Gerente segue com o texto do pen.
 */
describe('hub · G04 a desistência por quem lê (task 35)', () => {
	it('o corretor lê a resposta do Gerente; o Gerente, o aviso do corretor, como no pen', () => {
		expect(alertaDo('DESISTENCIA_AVISADA', 'CORRETOR')).toEqual({
			titulo: 'Desistência avisada',
			detalhe: 'O Gerente manteve a venda depois do seu aviso de desistência',
		})
		expect(alertaDo('DESISTENCIA_AVISADA', 'GERENTE')).toEqual(ALERTAS.DESISTENCIA_AVISADA)
		expect(alertaDo('DESISTENCIA_AVISADA', undefined)).toEqual(ALERTAS.DESISTENCIA_AVISADA)
		expect(alertaDo('LEAD_ENVIADO', 'CORRETOR')).toEqual(ALERTAS.LEAD_ENVIADO)
	})
})

import { describe, expect, it } from 'bun:test'
import type { EtapaCliente } from '@/components/hub/etapas'
import {
	destinoDeAbrirNegociacao,
	destinoDepoisDoInteresse,
	destinoDeRegistrarInteresse,
	leiturasDepoisDoInteresse,
} from './negociacaoDoCliente'

const ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('destinoDeAbrirNegociacao', () => {
	it('com a unidade escolhida, vai à B07 confirmar o interesse que já existe', () => {
		expect(destinoDeAbrirNegociacao('UNIDADE_ESCOLHIDA', ID)).toBe(`/dwhub/negociacoes/nova?cliente=${ID}`)
	})

	/** Teste de 28/09: o corretor abre direto, escolhendo a unidade, sem passar pelo funil. */
	it.each<EtapaCliente>(['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'VISITA_AGENDADA'])(
		'antes da unidade escolhida (%s), vai à B10 escolher a unidade e abrir num passo',
		etapa => {
			expect(destinoDeAbrirNegociacao(etapa, ID)).toBe(`/dwhub/imoveis?cliente=${ID}&abrir=1`)
		},
	)

	it.each<EtapaCliente>([
		'NEGOCIACAO_INICIADA',
		'FINANCIAMENTO',
		'INCONFORME',
		'CONFORME',
		'CONTRATO_ASSINADO',
	])('não oferece com negociação viva (%s)', etapa => {
		expect(destinoDeAbrirNegociacao(etapa, ID)).toBeNull()
	})
})

describe('destinoDeRegistrarInteresse', () => {
	/** B16: o corretor registra o interesse escolhendo a unidade na B10, enquanto não há negociação. */
	it.each<EtapaCliente>(['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'VISITA_AGENDADA', 'UNIDADE_ESCOLHIDA'])(
		'sem negociação viva (%s), vai à B10 escolher a unidade do interesse',
		etapa => {
			expect(destinoDeRegistrarInteresse(etapa, ID)).toBe(`/dwhub/imoveis?cliente=${ID}`)
		},
	)

	it.each<EtapaCliente>([
		'NEGOCIACAO_INICIADA',
		'FINANCIAMENTO',
		'INCONFORME',
		'CONFORME',
		'CONTRATO_ASSINADO',
	])('não oferece com negociação viva (%s)', etapa => {
		expect(destinoDeRegistrarInteresse(etapa, ID)).toBeNull()
	})
})

describe('destinoDepoisDoInteresse', () => {
	/** O interesse registrado na B10 volta ao cliente, onde ele aparece (jornada, unidade, aba). */
	it('volta ao detalhe do cliente', () => {
		expect(destinoDepoisDoInteresse(ID)).toBe(`/dwhub/clientes/${ID}`)
	})
})

describe('leiturasDepoisDoInteresse', () => {
	/** Sem recarregar a página (N1), o detalhe lido antes mostraria o cliente sem o interesse novo. */
	it('relê o detalhe do cliente e a aba de interesses dele', () => {
		expect(leiturasDepoisDoInteresse(ID)).toEqual([
			`/hub/admin/clientes/${ID}`,
			`/hub/admin/clientes/${ID}/interesses`,
		])
	})
})

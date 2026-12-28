import { describe, expect, it } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Esqueleto } from '@/components/hub/Esqueleto'
import {
	type DesenhoDoEsqueleto,
	desenhoDoEsqueleto,
	ESQUELETO_DA_TELA,
	type TelaComEsqueleto,
} from './esqueleto'

/**
 * A forma do carregamento de cada tela (supertask de 29/09, A7): o esqueleto tem a forma da tela que
 * vai chegar. As medidas são as do "Anexo A7" do anexo B, tiradas do código de cada tela.
 */
describe('hub · a forma do esqueleto de cada tela', () => {
	it('as visões gerais do percurso têm 3 indicadores, como a tela (anexo B, item 58)', () => {
		for (const tela of ['A01', 'B01', 'C01'] as const) {
			expect(ESQUELETO_DA_TELA[tela].forma).toBe('visao-geral')
			expect(ESQUELETO_DA_TELA[tela].indicadores).toBe(3)
		}
	})

	it('só a aba Duda desenha 4 indicadores (task 130.5)', () => {
		for (const [tela, desenho] of Object.entries(ESQUELETO_DA_TELA))
			expect(tela === 'DUDA' ? [4] : [0, 3]).toContain(desenho.indicadores)
	})

	it('as listas do percurso são cabeçalho, abas e tabela', () => {
		for (const tela of ['B04', 'A03', 'B02'] as const) {
			const d = ESQUELETO_DA_TELA[tela]
			expect(d.forma).toBe('lista')
			expect(d.abas).toBe(true)
			expect(d.principal).toBe('tabela')
			expect(d.lateral).toBe(0)
		}
	})

	it('os detalhes do percurso são cabeçalho de entidade, abas e duas colunas', () => {
		for (const tela of ['B16', 'B08', 'C02'] as const) {
			const d = ESQUELETO_DA_TELA[tela]
			expect(d.forma).toBe('detalhe')
			expect(d.topo).toBe('entidade')
			expect(d.abas).toBe(true)
			expect(d.lateral).toBe(400)
		}
	})

	it('a coluna da direita tem a largura da tela', () => {
		const lateral: Partial<Record<TelaComEsqueleto, DesenhoDoEsqueleto['lateral']>> = {
			A01: 460,
			A06: 420,
			A16: 420,
			B07: 420,
			B09: 440,
			C03: 400,
			C04: 420,
			C05: 420,
			C06: 440,
			G04: 400,
			G05: 420,
		}
		for (const [tela, largura] of Object.entries(lateral)) {
			expect(ESQUELETO_DA_TELA[tela as TelaComEsqueleto].lateral).toBe(
				largura as DesenhoDoEsqueleto['lateral'],
			)
		}
	})

	it('os formulários do correspondente são campos com a coluna da direita', () => {
		for (const tela of ['C04', 'C05'] as const) {
			expect(ESQUELETO_DA_TELA[tela].forma).toBe('formulario')
			expect(ESQUELETO_DA_TELA[tela].principal).toBe('campos')
		}
	})

	it('a C03 mostra a folha do visualizador à esquerda, e não linhas', () => {
		expect(ESQUELETO_DA_TELA.C03.principal).toBe('folha')
	})

	it('a B10 abre com a capa de 180 e a grade de cartões', () => {
		expect(ESQUELETO_DA_TELA.B10.topo).toBe('capa')
		expect(ESQUELETO_DA_TELA.B10.principal).toBe('grade')
	})

	it('as listas do Gerente com indicadores têm os 3 da tela', () => {
		for (const tela of ['A07', 'A09', 'A11', 'A15'] as const)
			expect(ESQUELETO_DA_TELA[tela].indicadores).toBe(3)
	})

	/** 125-D (C-20): a A02 trocou os três cartões por uma linha de texto, e o esqueleto não desenha cartão. */
	it('a A02 não desenha os 3 indicadores no esqueleto: eles viraram uma linha de texto', () => {
		expect(ESQUELETO_DA_TELA.A02.indicadores).toBe(0)
		expect(renderToStaticMarkup(createElement(Esqueleto, { forma: ESQUELETO_DA_TELA.A02 }))).not.toContain(
			'dwhub-indicadores',
		)
	})
})

/**
 * 125-D3 (C-22): sem o painel interno, o esqueleto das quatro listas (A02, A03, B04, B02) desenha a tabela no cartão
 * da lista (`dwhub-lista-da-tela-cartao`), e não no `Painel`. As outras listas ficam como eram.
 */
describe('hub · o esqueleto das quatro listas sem o painel interno (125-D3)', () => {
	const QUATRO = ['A02', 'A03', 'B04', 'B02'] as const
	const html = (desenho: DesenhoDoEsqueleto) =>
		renderToStaticMarkup(createElement(Esqueleto, { forma: desenho }))

	it('as quatro listas pedem a tabela sem o painel', () => {
		for (const tela of QUATRO)
			expect(ESQUELETO_DA_TELA[tela]).toMatchObject({ principal: 'tabela', semPainel: true })
	})

	it('a tabela das quatro vem no cartão da lista, sem o painel', () => {
		for (const tela of QUATRO) {
			const marcado = html(ESQUELETO_DA_TELA[tela])
			expect(marcado).toContain('dwhub-lista-da-tela-cartao dwhub-esqueleto-tabela')
			expect(marcado).not.toContain('dwhub-painel')
		}
	})

	it('a lista que não é das quatro segue no painel (par do controle)', () => {
		expect(ESQUELETO_DA_TELA.A07).not.toHaveProperty('semPainel')
		const marcado = html(ESQUELETO_DA_TELA.A07)
		expect(marcado).toContain('dwhub-painel dwhub-esqueleto-tabela')
		expect(marcado).not.toContain('dwhub-lista-da-tela')
	})
})

/** Task 130.1: o esqueleto da esteira tem a faixa do resumo e as seis colunas, sem um segundo título. */
it('hub · o esqueleto da esteira tem a forma do quadro', () => {
	const html = renderToStaticMarkup(createElement(Esqueleto, { forma: ESQUELETO_DA_TELA.ESTEIRA }))
	expect(html.match(/dwhub-esteira-resumo/g)).toHaveLength(1)
	expect(html.match(/dwhub-esteira-coluna/g)).toHaveLength(6)
	// no celular, a escolhida é a única à vista
	expect(html.match(/data-escolhida/g)).toHaveLength(1)
	expect(html).not.toContain('dwhub-cabecalho')
})

describe('hub · o desenho a partir da forma', () => {
	it('só a forma dá o desenho padrão dela', () => {
		expect(desenhoDoEsqueleto('lista')).toEqual({
			forma: 'lista',
			topo: 'cabecalho',
			indicadores: 0,
			abas: true,
			principal: 'tabela',
			linhas: 8,
			lateral: 0,
		})
		expect(desenhoDoEsqueleto('detalhe').topo).toBe('entidade')
		expect(desenhoDoEsqueleto('visao-geral').indicadores).toBe(3)
		expect(desenhoDoEsqueleto('formulario').principal).toBe('campos')
		expect(desenhoDoEsqueleto('painel').principal).toBe('linhas')
	})

	it('o desenho pronto passa como veio', () => {
		expect(desenhoDoEsqueleto(ESQUELETO_DA_TELA.C03)).toBe(ESQUELETO_DA_TELA.C03)
	})
})

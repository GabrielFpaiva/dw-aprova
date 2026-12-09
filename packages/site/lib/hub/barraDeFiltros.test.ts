import { describe, expect, it } from 'bun:test'
import {
	type DimensaoDaBarra,
	filtrosLigados,
	mostrarLimparTudo,
	mudancasDeLimparTudo,
	textoDoTotal,
} from './barraDeFiltros'

const LEADS = ['lead', 'leads'] as const

const origem: DimensaoDaBarra = {
	chave: 'origem',
	nome: 'Origem',
	opcoes: [
		{ id: 'INSTAGRAM', rotulo: 'Instagram' },
		{ id: 'INDICACAO', rotulo: 'Indicação' },
	],
	escolhido: null,
	todos: 'Todas as origens',
}

const corretor: DimensaoDaBarra = {
	chave: 'corretor',
	nome: 'Corretor',
	opcoes: [{ id: 'c1', rotulo: 'Ana Souza' }],
	escolhido: null,
	todos: 'Todos os corretores',
	ausente: 'Sem leads no momento',
}

describe('filtrosLigados (L-1)', () => {
	it('sem nenhuma dimensão escolhida, nenhum chip', () => {
		expect(filtrosLigados([origem, corretor])).toEqual([])
	})

	it('sem dimensões, nenhum chip', () => {
		expect(filtrosLigados([])).toEqual([])
	})

	it('a dimensão escolhida vira o chip "<nome>: <rótulo da opção>"', () => {
		expect(filtrosLigados([{ ...origem, escolhido: 'INSTAGRAM' }])).toEqual([
			{ chave: 'origem', rotulo: 'Origem: Instagram' },
		])
	})

	it('os chips seguem a ordem das dimensões, não a da escolha', () => {
		const chips = filtrosLigados([
			{ ...origem, escolhido: 'INDICACAO' },
			{ ...corretor, escolhido: 'c1' },
		])
		expect(chips.map(c => c.chave)).toEqual(['origem', 'corretor'])
		const invertido = filtrosLigados([
			{ ...corretor, escolhido: 'c1' },
			{ ...origem, escolhido: 'INDICACAO' },
		])
		expect(invertido.map(c => c.chave)).toEqual(['corretor', 'origem'])
	})

	it('só entram as dimensões escolhidas, entre as que não estão', () => {
		expect(filtrosLigados([origem, { ...corretor, escolhido: 'c1' }])).toEqual([
			{ chave: 'corretor', rotulo: 'Corretor: Ana Souza' },
		])
	})

	it('escolhido vazio ("todos" do comTodos) não vira chip', () => {
		expect(filtrosLigados([{ ...origem, escolhido: '' }])).toEqual([])
	})

	it('escolhido fora das opções com ausente vira chip com o texto do ausente', () => {
		expect(filtrosLigados([{ ...corretor, escolhido: 'c-que-sumiu' }])).toEqual([
			{ chave: 'corretor', rotulo: 'Corretor: Sem leads no momento' },
		])
	})

	it('escolhido fora das opções sem ausente não vira chip', () => {
		expect(filtrosLigados([{ ...origem, escolhido: 'TELEFONE' }])).toEqual([])
	})

	it('escolhido fora das opções com ausente vazio não vira chip', () => {
		expect(filtrosLigados([{ ...origem, escolhido: 'TELEFONE', ausente: '' }])).toEqual([])
	})

	it('ausente só de espaços conta como presente', () => {
		expect(filtrosLigados([{ ...origem, escolhido: 'TELEFONE', ausente: ' ' }])).toEqual([
			{ chave: 'origem', rotulo: 'Origem:  ' },
		])
	})

	it('id repetido nas opções: a primeira vence', () => {
		const dupla: DimensaoDaBarra = {
			...origem,
			escolhido: 'X',
			opcoes: [
				{ id: 'X', rotulo: 'Primeira' },
				{ id: 'X', rotulo: 'Segunda' },
			],
		}
		expect(filtrosLigados([dupla])).toEqual([{ chave: 'origem', rotulo: 'Origem: Primeira' }])
	})

	it('a mesma chave em duas dimensões dá dois chips', () => {
		const chips = filtrosLigados([
			{ ...origem, escolhido: 'INSTAGRAM' },
			{ ...origem, nome: 'Canal', escolhido: 'INDICACAO' },
		])
		expect(chips).toEqual([
			{ chave: 'origem', rotulo: 'Origem: Instagram' },
			{ chave: 'origem', rotulo: 'Canal: Indicação' },
		])
	})

	it('escolhido dentro das opções usa o rótulo da opção, mesmo com ausente', () => {
		expect(filtrosLigados([{ ...corretor, escolhido: 'c1' }])).toEqual([
			{ chave: 'corretor', rotulo: 'Corretor: Ana Souza' },
		])
	})
})

describe('textoDoTotal (L-1)', () => {
	it('sem total (a API de antes, ou relendo), nada', () => {
		expect(textoDoTotal(undefined, 10, LEADS)).toBeNull()
		expect(textoDoTotal(undefined, undefined, LEADS)).toBeNull()
	})

	it('total inválido conta como indefinido: NaN, negativo, não inteiro', () => {
		expect(textoDoTotal(Number.NaN, 10, LEADS)).toBeNull()
		expect(textoDoTotal(-1, 10, LEADS)).toBeNull()
		expect(textoDoTotal(2.5, 10, LEADS)).toBeNull()
	})

	it('daAba indefinido: só o total', () => {
		expect(textoDoTotal(7, undefined, LEADS)).toBe('7 leads')
	})

	it('daAba inválido conta como indefinido: NaN, negativo, não inteiro', () => {
		expect(textoDoTotal(7, Number.NaN, LEADS)).toBe('7 leads')
		expect(textoDoTotal(7, -3, LEADS)).toBe('7 leads')
		expect(textoDoTotal(7, 9.5, LEADS)).toBe('7 leads')
	})

	it('total igual ao da aba: só o total', () => {
		expect(textoDoTotal(10, 10, LEADS)).toBe('10 leads')
	})

	it('total maior que o da aba (leitura velha de um lado): só o total', () => {
		expect(textoDoTotal(12, 10, LEADS)).toBe('12 leads')
	})

	it('total menor que o da aba: "N de M"', () => {
		expect(textoDoTotal(4, 10, LEADS)).toBe('4 de 10 leads')
	})

	it('1 lead sozinho usa o singular', () => {
		expect(textoDoTotal(1, undefined, LEADS)).toBe('1 lead')
		expect(textoDoTotal(1, 1, LEADS)).toBe('1 lead')
	})

	it('1 de 3 usa o plural', () => {
		expect(textoDoTotal(1, 3, LEADS)).toBe('1 de 3 leads')
	})

	it('0 de 1 usa o plural: o "de M" é sempre plural', () => {
		expect(textoDoTotal(0, 1, LEADS)).toBe('0 de 1 leads')
	})

	it('zero sem aba (ou aba vazia) diz "0 leads"', () => {
		expect(textoDoTotal(0, undefined, LEADS)).toBe('0 leads')
		expect(textoDoTotal(0, 0, LEADS)).toBe('0 leads')
	})

	it('infinito conta como indefinido, no total e no da aba', () => {
		expect(textoDoTotal(Number.POSITIVE_INFINITY, 10, LEADS)).toBeNull()
		expect(textoDoTotal(Number.NEGATIVE_INFINITY, 10, LEADS)).toBeNull()
		expect(textoDoTotal(7, Number.POSITIVE_INFINITY, LEADS)).toBe('7 leads')
	})

	it('menos zero imprime "0"', () => {
		expect(textoDoTotal(-0, undefined, LEADS)).toBe('0 leads')
		expect(textoDoTotal(-0, 5, LEADS)).toBe('0 de 5 leads')
	})

	it('zero com a aba cheia (a busca não achou) diz "0 de M leads"', () => {
		expect(textoDoTotal(0, 25, LEADS)).toBe('0 de 25 leads')
	})

	it('milhar em pt-BR', () => {
		expect(textoDoTotal(1234, undefined, LEADS)).toBe('1.234 leads')
		expect(textoDoTotal(1234, 12345, LEADS)).toBe('1.234 de 12.345 leads')
	})

	it('a unidade vem de quem chama', () => {
		expect(textoDoTotal(2, 5, ['cliente', 'clientes'])).toBe('2 de 5 clientes')
		expect(textoDoTotal(1, undefined, ['cliente', 'clientes'])).toBe('1 cliente')
	})
})

describe('mudancasDeLimparTudo (L-1)', () => {
	it('põe null em cada chave das dimensões e na busca', () => {
		expect(mudancasDeLimparTudo([origem, corretor])).toEqual({ origem: null, corretor: null, busca: null })
	})

	it('sem dimensões, só a busca', () => {
		expect(mudancasDeLimparTudo([])).toEqual({ busca: null })
	})

	it('a aba, a ordem e a página não entram', () => {
		const mudancas = mudancasDeLimparTudo([origem])
		expect(Object.keys(mudancas)).toEqual(['origem', 'busca'])
	})

	it('a mesma chave em duas dimensões é um só campo', () => {
		expect(mudancasDeLimparTudo([origem, { ...origem, nome: 'Canal' }])).toEqual({
			origem: null,
			busca: null,
		})
	})

	it('devolve um objeto novo a cada chamada', () => {
		const a = mudancasDeLimparTudo([origem])
		a.origem = 'INSTAGRAM'
		expect(mudancasDeLimparTudo([origem])).toEqual({ origem: null, busca: null })
	})
})

describe('mostrarLimparTudo (L-1)', () => {
	it('sem chip e sem busca, não aparece', () => {
		expect(mostrarLimparTudo(0, '')).toBe(false)
		expect(mostrarLimparTudo(0, '   ')).toBe(false)
	})

	it('com um chip ou mais, aparece', () => {
		expect(mostrarLimparTudo(1, '')).toBe(true)
		expect(mostrarLimparTudo(3, '')).toBe(true)
	})

	it('com busca não vazia (aparada), aparece', () => {
		expect(mostrarLimparTudo(0, 'Ana')).toBe(true)
		expect(mostrarLimparTudo(0, '  Ana ')).toBe(true)
	})
})

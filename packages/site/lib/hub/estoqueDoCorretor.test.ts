import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	empreendimentosNaB10,
	mensagemDoInteressePeloEstoque,
	numerosDaA09,
	recorteDaA09,
	subtituloDaB10,
} from './estoqueDoCorretor'

const LIDOS = [
	{ id: 'e1', nome: 'Reserva do Vale', valor: '281000.00', capa: null },
	{ id: 'e2', nome: 'Alto da Serra', valor: null, capa: 'https://capa' },
	// a API de antes da task 93 não manda o valor
	{ id: 'e3', nome: 'Jardim Atlântico', capa: null },
]

/** Task 93 (reunião de 08/10): a B10 lista empreendimentos, com o valor do prédio, e não unidades. */
describe('hub · B10 sem unidade', () => {
	it('cada cartão traz o valor do empreendimento; sem valor, "Valor a informar"', () => {
		expect(empreendimentosNaB10(LIDOS, '').map(e => [e.nome, e.valor])).toEqual([
			['Reserva do Vale', 'R$ 281.000'],
			['Alto da Serra', 'Valor a informar'],
			['Jardim Atlântico', 'Valor a informar'],
		])
	})

	it('a busca recorta pelo nome, sem diferenciar maiúscula nem acento', () => {
		expect(empreendimentosNaB10(LIDOS, 'atlantico').map(e => e.id)).toEqual(['e3'])
		expect(empreendimentosNaB10(LIDOS, '  VALE ').map(e => e.id)).toEqual(['e1'])
	})

	it('o subtítulo diz o que a tela pede', () => {
		expect(subtituloDaB10(3, null)).toBe(
			'3 empreendimentos à venda · consulta apenas, o estoque é do Gerente',
		)
		expect(subtituloDaB10(1, null)).toBe('1 empreendimento à venda · consulta apenas, o estoque é do Gerente')
		expect(subtituloDaB10(3, 'INTERESSE')).toBe(
			'Escolha o empreendimento e a preferência de andar para registrar o interesse do cliente',
		)
		expect(subtituloDaB10(3, 'ABRIR')).toBe(
			'Escolha o empreendimento e a preferência de andar para abrir a negociação do cliente',
		)
	})

	it('a recusa do interesse: empreendimento fora da venda tem texto próprio', () => {
		expect(mensagemDoInteressePeloEstoque(new ErroDaApi(409, 'EMPREENDIMENTO_INDISPONIVEL'))).toBe(
			'Esse empreendimento saiu da venda. Escolha outro.',
		)
		expect(mensagemDoInteressePeloEstoque(new Error('rede'))).toBe(
			'Não foi possível registrar o interesse agora. Tente de novo.',
		)
	})
})

describe('hub · A09 sem unidade', () => {
	it('os números do Gerente: publicados, pré-lançamento e sem valor informado', () => {
		expect(
			numerosDaA09([
				{ publicado: true, valor: '281000.00' },
				{ publicado: true, valor: null },
				{ publicado: false },
			]),
		).toEqual({
			publicados: { valor: 2, detalhe: 'à venda no app' },
			preLancamento: { valor: 1, detalhe: 'fora do app e da venda' },
			semValor: { valor: 2, detalhe: 'sem ele, a venda não assina' },
		})
		expect(numerosDaA09([{ publicado: true, valor: '1.00' }]).semValor).toEqual({
			valor: 0,
			detalhe: 'todos com valor',
		})
	})

	/**
	 * A API recorta a lista pelo `?situacao=`, e os números saíam da lista recortada: com "Publicados", o
	 * Pré-lançamento dava 0. A tela lê a lista inteira, conta sobre ela e recorta só a tabela.
	 */
	it('o filtro de situação recorta a tabela, e os números continuam sobre o estoque inteiro', () => {
		const todos = [
			{ id: 'p1', publicado: true, valor: '281000.00' },
			{ id: 'p2', publicado: false, valor: null },
			{ id: 'p3', publicado: false, valor: '199000.00' },
		]

		expect(recorteDaA09(todos, 'PUBLICADO').map(e => e.id)).toEqual(['p1'])
		expect(recorteDaA09(todos, 'PRE_LANCAMENTO').map(e => e.id)).toEqual(['p2', 'p3'])
		expect(recorteDaA09(todos, null).map(e => e.id)).toEqual(['p1', 'p2', 'p3'])
		expect(numerosDaA09(todos).preLancamento.valor).toBe(2)
	})
})

describe('hub · B10 cliente fora da carteira (A8)', () => {
	it('CLIENTE_NAO_ENCONTRADO no registro do interesse manda voltar a Clientes', () => {
		const texto = mensagemDoInteressePeloEstoque(new ErroDaApi(404, 'CLIENTE_NAO_ENCONTRADO'))
		expect(texto).toBe('Este cliente não está mais na sua carteira. Volte a Clientes e atualize a página.')
		expect(texto).not.toBe('Não foi possível registrar o interesse agora. Tente de novo.')
	})
})

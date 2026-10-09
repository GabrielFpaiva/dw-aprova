import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { empreendimentosNaB10, mensagemDoInteressePeloEstoque, subtituloDaB10 } from './estoqueDoCorretor'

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
		expect(subtituloDaB10(3, null)).toBe('3 empreendimentos à venda · consulta apenas, o estoque é do Gerente')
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

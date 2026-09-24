import { describe, expect, it } from 'bun:test'
import { itensDoFixture, VALORES_DO_FIXTURE } from '@test/support/pdfDaSimulacao'
import { type ItemDeTexto, lerItens, TOTAL_DE_CAMPOS } from './index'

/** Uma página mínima do simulador: o título, o "RESULTADO" e o que o teste acrescentar. */
const pagina = (...itens: ItemDeTexto[]): ItemDeTexto[] => [
	{ str: 'SIMULAÇÃO - Simula Operação Imobiliária', x: 40, y: 800, largura: 230 },
	{ str: 'RESULTADO DA SIMULAÇÃO', x: 40, y: 775, largura: 120 },
	...itens,
]
/** Um rótulo que termina em x=160 e o valor em x=164, na linha `y`. */
const par = (rotulo: string, valor: string, y: number): ItemDeTexto[] => [
	{ str: rotulo, x: 160 - rotulo.length * 4, y, largura: rotulo.length * 4 },
	{ str: valor, x: 164, y, largura: valor.length * 4 },
]

describe('leitor do PDF da Caixa · o fixture sintético', () => {
	it('lê cada campo do fixture, conferido um a um', async () => {
		const { campos, naoEncontrados } = lerItens(await itensDoFixture())
		expect(naoEncontrados).toEqual([])
		for (const [campo, valor] of Object.entries(VALORES_DO_FIXTURE))
			expect({ campo, valor: campos[campo as keyof typeof campos] }).toEqual({ campo, valor })
	})

	it('rótulo em duas linhas: o valor fica no meio delas', async () => {
		const { campos } = lerItens(await itensDoFixture())
		expect(campos.valorFinanciado).toBe('145000.00')
		expect(campos.subsidio).toBe('30000.00')
		expect(campos.valorUnidade).toBe('180000.00')
	})

	it('item de produto em duas linhas vira um texto só', async () =>
		expect(lerItens(await itensDoFixture()).campos.itemProduto).toBe('NPMCMV - Imóvel Novo Individual'))

	it('campo opcional vazio no PDF é nulo, e não "não encontrado"', async () => {
		const { campos, naoEncontrados } = lerItens(await itensDoFixture())
		expect(campos.prazoConstrucaoMeses).toBeNull()
		expect(naoEncontrados).not.toContain('prazoConstrucaoMeses')
	})

	it('rótulo que não está no PDF volta em naoEncontrados, e o resto é lido', async () => {
		const { campos, naoEncontrados } = lerItens(await itensDoFixture({ semRotulo: ['Valor de Avaliação:'] }))
		expect(naoEncontrados).toEqual(['valorAvaliacao'])
		expect(campos.valorAvaliacao).toBeUndefined()
		expect(campos.valorUnidade).toBe('180000.00')
	})

	it('sem o de cima, usa o repetido do bloco de baixo', async () => {
		const { campos, naoEncontrados } = lerItens(
			await itensDoFixture({ semRotulo: ['Valor da Entrada:', 'Prazo:', 'Financiamento/Empréstimo:'] }),
		)
		expect(naoEncontrados).toEqual([])
		expect(campos.entrada).toBe('10000.00')
		expect(campos.prazoMeses).toBe(420)
		expect(campos.valorFinanciado).toBe('145000.00')
	})

	it('o "Valor do Imóvel" de baixo não substitui avaliação nem compra e venda: é ambíguo', async () => {
		const { naoEncontrados } = lerItens(
			await itensDoFixture({ semRotulo: ['Valor de Avaliação:', 'Devedor Portabilidade:'] }),
		)
		expect(naoEncontrados).toEqual(['valorAvaliacao', 'valorUnidade'])
	})

	it('conta o total de campos para o "Lido: X de Y"', () => expect(TOTAL_DE_CAMPOS).toBe(32))

	it('PDF sem o título do simulador não é reconhecido', async () => {
		const itens = await itensDoFixture({ semTitulo: true })
		expect(() => lerItens(itens)).toThrow('PDF_NAO_RECONHECIDO')
	})
})

describe('leitor do PDF da Caixa · formatos, sobre itens escritos à mão', () => {
	const ler = (...itens: ItemDeTexto[]) => lerItens(pagina(...itens)).campos
	it('dinheiro com e sem "R$"', () => {
		expect(ler(...par('Valor da Entrada:', 'R$ 1.234.567,89', 700)).entrada).toBe('1234567.89')
		expect(ler(...par('1ª Prestação:', '999,99', 700)).parcelaEstimada).toBe('999.99')
	})
	it('percentual com vírgula, com uma casa e sem casa', () => {
		expect(ler(...par('Comprometimento da Renda:', '29,87%', 700)).comprometimentoRendaPct).toBe('29.87')
		expect(ler(...par('% Desconto Taxa de Juros:', '0,5%', 700)).descontoJurosPct).toBe('0.50')
		expect(ler(...par('Cota Máxima de Financiamento:', '100%', 700)).cotaMaximaPct).toBe('100.00')
	})
	it('juros ficam como o PDF imprime, com ponto', () =>
		expect(ler(...par('Juros Nominais:', 'TR + 4.5000% a.a.', 700)).jurosNominais).toBe('TR + 4.5000% a.a.'))
	it('participação do proponente vem com ponto', () => {
		const itens = pagina(
			{ str: 'Data de Nascimento', x: 40, y: 390, largura: 80 },
			{ str: 'Renda Individual', x: 200, y: 390, largura: 70 },
			{ str: 'Participação', x: 360, y: 390, largura: 50 },
			{ str: '01/02/1985', x: 40, y: 375, largura: 45 },
			{ str: 'R$ 5.000,00', x: 200, y: 375, largura: 45 },
			{ str: '100.00%', x: 360, y: 375, largura: 30 },
			{ str: '1 item(ns) encontrado(s)', x: 40, y: 360, largura: 90 },
		)
		expect(lerItens(itens).campos.proponentes).toEqual([
			{ nascimento: '1985-02-01', renda: '5000.00', participacaoPct: '100.00' },
		])
	})
	it('prazo com e sem "meses"', () => {
		expect(ler(...par('Prazo:', '360 meses', 700)).prazoMeses).toBe(360)
		expect(ler(...par('Prazo de Amortização:', '300', 700)).prazoMeses).toBe(300)
	})
	it('rótulo e valor colados num item só (o pdf.js junta o que está perto na linha)', () => {
		const { campos } = lerItens(
			pagina(
				{ str: 'Valor de Avaliação: R$ 185.000,00', x: 92, y: 750, largura: 124 },
				{ str: 'Cota Máxima de Financiamento: 80%', x: 318, y: 750, largura: 132 },
				{ str: 'Prazo de Construção: ', x: 81, y: 440, largura: 81 },
			),
		)
		expect(campos.valorAvaliacao).toBe('185000.00')
		expect(campos.cotaMaximaPct).toBe('80.00')
		expect(campos.prazoConstrucaoMeses).toBeNull()
	})
	it('texto de pergunta com dois-pontos no meio não vira rótulo', () => {
		const { naoEncontrados } = lerItens(pagina({ str: 'pelo FGTS/União: Não', x: 40, y: 300, largura: 80 }))
		expect(naoEncontrados).toContain('valorAvaliacao')
	})
	it('valor que não converte vira "não encontrado", sem inventar número', () => {
		const { campos, naoEncontrados } = lerItens(pagina(...par('Valor de Avaliação:', 'R$ 1.2x4,00', 700)))
		expect(campos.valorAvaliacao).toBeUndefined()
		expect(naoEncontrados).toContain('valorAvaliacao')
	})
	it('texto acima de 120 caracteres vira "não encontrado"', () => {
		const { naoEncontrados } = lerItens(pagina(...par('Seguradora:', 'x'.repeat(121), 700)))
		expect(naoEncontrados).toContain('seguradora')
	})
	it('pergunta sem resposta vira "não encontrado"', () => {
		const { naoEncontrados } = lerItens(
			pagina({ str: 'Algum dos participantes é Servidor Público?', x: 40, y: 300, largura: 150 }),
		)
		expect(naoEncontrados).toContain('perguntas.servidorPublico')
	})
})

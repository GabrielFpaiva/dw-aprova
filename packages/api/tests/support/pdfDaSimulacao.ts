import type { ValoresSimulacao } from '@financiamento/entities'
import type { ItemDeTexto } from '@financiamento/objects/leitor'
import { PDFDocument, type PDFFont, StandardFonts } from 'pdf-lib'

/**
 * O PDF do simulador da Caixa, **sintético**. O PDF da reunião de 22/09 tem dado pessoal de uma
 * cliente real e não entra no repositório (spec da simulação por PDF, §11): aqui vão os mesmos
 * rótulos nas mesmas posições do layout que a spec levantou (§2), com valores inventados. Como o
 * leitor trabalha por posição, ele lê este do mesmo jeito que lê o de verdade.
 *
 * Layout (A4, em pontos, y de baixo para cima): duas colunas, rótulos terminando em ":" alinhados à
 * direita em x=160 e x=433, valores começando em x=164 e x=437, linhas a cada 20 pt.
 */
const ROTULO = { esquerda: 160, direita: 433 } as const
const VALOR = { esquerda: 164, direita: 437 } as const
const TAMANHO = 8

type Coluna = keyof typeof ROTULO
/** Um rótulo (uma ou duas linhas) e o valor à direita, que pode ter duas linhas. */
interface Linha {
	coluna: Coluna
	y: number
	rotulo: string[]
	valor: string[]
}

const RESULTADO: Linha[] = [
	{ coluna: 'esquerda', y: 750, rotulo: ['Valor de Avaliação:'], valor: ['R$ 185.000,00'] },
	{
		coluna: 'esquerda',
		y: 730,
		rotulo: ['Valor de Compra e Venda/Saldo', 'Devedor Portabilidade:'],
		valor: ['R$ 180.000,00'],
	},
	{ coluna: 'esquerda', y: 710, rotulo: ['Valor do', 'Financiamento/Empréstimo:'], valor: ['R$ 145.000,00'] },
	{ coluna: 'esquerda', y: 690, rotulo: ['Valor da Entrada:'], valor: ['R$ 10.000,00'] },
	{ coluna: 'esquerda', y: 670, rotulo: ['Valor do Subsídio', '(Complemento):'], valor: ['R$ 30.000,00'] },
	{ coluna: 'esquerda', y: 650, rotulo: ['Prazo:'], valor: ['420 meses'] },
	{ coluna: 'esquerda', y: 630, rotulo: ['Prazo de Carência:'], valor: ['0 meses'] },
	{ coluna: 'esquerda', y: 610, rotulo: ['Sistema de Amortização/Indexador:'], valor: ['PRICE / TR'] },
	{ coluna: 'esquerda', y: 590, rotulo: ['Juros Nominais:'], valor: ['TR + 4.0000% a.a.'] },
	{ coluna: 'direita', y: 750, rotulo: ['Cota Máxima de Financiamento:'], valor: ['80%'] },
	{ coluna: 'direita', y: 730, rotulo: ['Comprometimento da Renda:'], valor: ['24,29%'] },
	{ coluna: 'direita', y: 710, rotulo: ['Prazo Máximo:'], valor: ['420 meses'] },
	{ coluna: 'direita', y: 690, rotulo: ['Seguradora:'], valor: ['CAIXA SEGURADORA'] },
	{ coluna: 'direita', y: 670, rotulo: ['Tipo de Pagamento:'], valor: ['Débito em conta'] },
	{ coluna: 'direita', y: 650, rotulo: ['1ª Prestação:'], valor: ['849,31'] },
	{ coluna: 'direita', y: 630, rotulo: ['Juros Efetivos:'], valor: ['TR + 4.0742% a.a.'] },
	{ coluna: 'direita', y: 610, rotulo: ['% Desconto Taxa de Juros:'], valor: ['0,5%'] },
]

/** O bloco de baixo. Alguns rótulos repetem os de cima; "Prazo de Construção" e "Carência" vêm vazios. */
const OPERACAO: Linha[] = [
	{ coluna: 'esquerda', y: 540, rotulo: ['Tipo de Pessoa:'], valor: ['Física'] },
	{ coluna: 'esquerda', y: 520, rotulo: ['Tipo de Financiamento:'], valor: ['Aquisição de imóvel novo'] },
	{ coluna: 'esquerda', y: 500, rotulo: ['Cidade:'], valor: ['JOAO PESSOA - PB'] },
	{ coluna: 'esquerda', y: 480, rotulo: ['Item de Produto:'], valor: ['NPMCMV - Imóvel Novo', 'Individual'] },
	{ coluna: 'esquerda', y: 460, rotulo: ['Renda Bruta:'], valor: ['R$ 3.500,00'] },
	{ coluna: 'esquerda', y: 440, rotulo: ['Prazo de Construção:'], valor: [] },
	{ coluna: 'esquerda', y: 420, rotulo: ['Data da Simulação:'], valor: ['20/09/2026'] },
	{ coluna: 'direita', y: 540, rotulo: ['Valor do Imóvel:'], valor: ['R$ 180.000,00'] },
	{ coluna: 'direita', y: 520, rotulo: ['Entrada:'], valor: ['R$ 10.000,00'] },
	{ coluna: 'direita', y: 500, rotulo: ['Financiamento:'], valor: ['R$ 145.000,00'] },
	{ coluna: 'direita', y: 480, rotulo: ['Prazo de Amortização:'], valor: ['420'] },
	{ coluna: 'direita', y: 460, rotulo: ['Carência:'], valor: [] },
	{ coluna: 'direita', y: 440, rotulo: ['Sistema:'], valor: ['PRICE / TR'] },
	{ coluna: 'direita', y: 420, rotulo: ['Data de Nascimento:'], valor: ['15/03/1990'] },
]

/** Cada pergunta: as linhas do texto e a resposta, na linha indicada. */
const PERGUNTAS: { linhas: string[]; resposta: 'Sim' | 'Não'; naLinha: number }[] = [
	{
		linhas: ['Possui 3 anos de trabalho sob regime do FGTS somando-se todos os períodos trabalhados?'],
		resposta: 'Sim',
		naLinha: 0,
	},
	{
		linhas: [
			'Proponente ou o imóvel, objeto do financiamento, já foi beneficiado com subsídio concedido',
			'pelo FGTS/União:',
		],
		resposta: 'Não',
		naLinha: 1,
	},
	{ linhas: ['Você tem ou gostaria de ter relacionamento com a Caixa?'], resposta: 'Sim', naLinha: 0 },
	{ linhas: ['Algum dos participantes é Servidor Público?'], resposta: 'Não', naLinha: 0 },
	{
		linhas: ['Você tem ou gostaria de ter crédito salário na CAIXA ou produto de Previdência?'],
		resposta: 'Não',
		naLinha: 0,
	},
	{ linhas: ['Possui mais de um comprador e/ou dependente na proposta? :'], resposta: 'Sim', naLinha: 0 },
	{
		linhas: ['O Lote onde a construção será edificada está alienado e/ou hipotecado?'],
		resposta: 'Não',
		naLinha: 0,
	},
]

/** O que o leitor tem de achar no fixture, campo a campo. */
export const VALORES_DO_FIXTURE: ValoresSimulacao = {
	valorAvaliacao: '185000.00',
	valorUnidade: '180000.00',
	valorFinanciado: '145000.00',
	entrada: '10000.00',
	subsidio: '30000.00',
	cotaMaximaPct: '80.00',
	comprometimentoRendaPct: '24.29',
	prazoMeses: 420,
	prazoMaximoMeses: 420,
	carenciaMeses: 0,
	sistemaAmortizacao: 'PRICE / TR',
	seguradora: 'CAIXA SEGURADORA',
	tipoPagamento: 'Débito em conta',
	parcelaEstimada: '849.31',
	jurosNominais: 'TR + 4.0000% a.a.',
	jurosEfetivos: 'TR + 4.0742% a.a.',
	descontoJurosPct: '0.50',
	tipoPessoa: 'Física',
	tipoFinanciamento: 'Aquisição de imóvel novo',
	cidade: 'JOAO PESSOA - PB',
	itemProduto: 'NPMCMV - Imóvel Novo Individual',
	rendaConsiderada: '3500.00',
	prazoConstrucaoMeses: null,
	dataSimulacao: '2026-09-20',
	perguntas: {
		fgtsTresAnos: true,
		subsidioAnterior: false,
		relacionamentoCaixa: true,
		servidorPublico: false,
		creditoSalarioOuPrevidencia: false,
		maisDeUmComprador: true,
		loteAlienado: false,
	},
}

export interface OpcoesDoFixture {
	/** Tira o título: vira um PDF que não é do simulador. */
	semTitulo?: boolean
	/** Escreve na página 2, que no PDF real da reunião veio em branco. */
	textoNaSegundaPagina?: boolean
	/** As sete perguntas vão para o topo da página 2, como com mais proponentes na tabela. */
	perguntasNaSegundaPagina?: boolean
	/** A página 1 sai sem o título, e ele aparece só na página 2. */
	tituloNaSegundaPagina?: boolean
	/** Rótulos (a última linha deles, como aparece no PDF) que somem do fixture. */
	semRotulo?: string[]
}

let fonte: PDFFont | undefined
async function helvetica(): Promise<PDFFont> {
	fonte ??= await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
	return fonte
}

/** Os itens de texto da página 1, como o pdf.js os devolve (x e y da linha de base, e a largura). */
export async function itensDoFixture(opcoes: OpcoesDoFixture = {}): Promise<ItemDeTexto[]> {
	const f = await helvetica()
	const item = (str: string, x: number, y: number, tamanho = TAMANHO): ItemDeTexto => ({
		str,
		x,
		y,
		largura: f.widthOfTextAtSize(str, tamanho),
	})
	const itens: ItemDeTexto[] = []
	if (!opcoes.semTitulo) itens.push(item('SIMULAÇÃO - Simula Operação Imobiliária', 40, 800, 12))
	itens.push(item('RESULTADO DA SIMULAÇÃO', 40, 775, 10))
	itens.push(item('DADOS DA OPERAÇÃO', 40, 560, 10))

	for (const linha of [...RESULTADO, ...OPERACAO]) {
		if (opcoes.semRotulo?.includes(linha.rotulo.at(-1) as string)) continue
		// Rótulo de duas linhas: o valor fica no meio delas.
		const ys = linha.rotulo.length === 1 ? [linha.y] : [linha.y + 4.5, linha.y - 4.5]
		linha.rotulo.forEach((texto, i) => {
			itens.push(item(texto, ROTULO[linha.coluna] - f.widthOfTextAtSize(texto, TAMANHO), ys[i] as number))
		})
		linha.valor.forEach((texto, i) => {
			itens.push(item(texto, VALOR[linha.coluna], linha.y - i * 9))
		})
	}

	itens.push(
		item('Data de Nascimento', 40, 390),
		item('Renda Individual', 200, 390),
		item('Participação', 360, 390),
	)
	const proponentes = [
		['15/03/1990', 'R$ 2.100,00', '60.00%'],
		['22/07/1992', 'R$ 1.400,00', '40.00%'],
	]
	proponentes.forEach((p, i) => {
		const y = 375 - i * 13
		itens.push(item(p[0] as string, 40, y), item(p[1] as string, 200, y), item(p[2] as string, 360, y))
	})
	itens.push(item(`${proponentes.length} item(ns) encontrado(s)`, 40, 345))

	let y = 320
	for (const p of PERGUNTAS) {
		p.linhas.forEach((texto, i) => {
			itens.push(item(texto, 40, y - i * 9, 7))
		})
		itens.push(item(p.resposta, 520, y - p.naLinha * 9, 7))
		y -= 15 + (p.linhas.length - 1) * 9
	}
	return itens
}

/** Onde as perguntas começam na página 1 (`itensDoFixture`): abaixo disto, só elas. */
const TOPO_DAS_PERGUNTAS = 330
/** Quanto sobem as perguntas levadas à página 2: a primeira sai em y=770, no topo dela. */
const SUBIDA_NA_SEGUNDA = 450

/** O fixture como PDF de verdade: os mesmos itens na página 1 e a página 2 em branco. */
export async function gerarPdfDaSimulacao(opcoes: OpcoesDoFixture = {}): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	const f = await doc.embedFont(StandardFonts.Helvetica)
	const pagina = doc.addPage([595.28, 841.89])
	const segunda = doc.addPage([595.28, 841.89])
	const itens = await itensDoFixture({
		...opcoes,
		semTitulo: opcoes.semTitulo || opcoes.tituloNaSegundaPagina,
	})
	for (const i of itens) {
		// O tamanho volta da largura: título 12, cabeçalhos 10, perguntas 7, o resto 8.
		const tamanho = [12, 10, 8, 7].find(t => Math.abs(f.widthOfTextAtSize(i.str, t) - i.largura) < 0.01) ?? 8
		if (opcoes.perguntasNaSegundaPagina && i.y < TOPO_DAS_PERGUNTAS)
			segunda.drawText(i.str, { x: i.x, y: i.y + SUBIDA_NA_SEGUNDA, size: tamanho, font: f })
		else pagina.drawText(i.str, { x: i.x, y: i.y, size: tamanho, font: f })
	}
	if (opcoes.textoNaSegundaPagina) segunda.drawText('Observações', { x: 40, y: 800, size: 8, font: f })
	if (opcoes.tituloNaSegundaPagina)
		segunda.drawText('SIMULAÇÃO - Simula Operação Imobiliária', { x: 40, y: 800, size: 12, font: f })
	return doc.save()
}

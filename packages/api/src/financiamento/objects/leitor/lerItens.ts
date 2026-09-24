import { BaseError } from '@shared/types/BaseError'
import { PERGUNTAS, type PerguntasDaSimulacao, type ValoresSimulacao } from '../../entities'
import type { ApplicationErrors } from '../../errors'
import type { CamposLidos, ItemDeTexto, LeituraDaSimulacao } from './LeitorDeSimulacaoCaixa'

/**
 * Casa rótulo e valor pela posição, no layout do simulador (spec da simulação por PDF, §2):
 *
 * - duas colunas; os rótulos terminam em ":" e ficam alinhados à direita, e o valor começa logo
 *   depois (rótulo até x≈160 e valor em x≈164; na coluna da direita, 433 e 437);
 * - rótulo e valor na mesma linha (y ± 4). Rótulo que quebra linha vira dois itens com o valor no
 *   meio ("Valor do" / "Financiamento/Empréstimo:");
 * - os proponentes numa tabela, e as sete perguntas no fim, cada resposta num item "Sim" ou "Não".
 *
 * Os formatos não são uniformes: dinheiro `R$ 1.234,56` (a 1ª prestação vem sem "R$"), percentual
 * com vírgula e casas variáveis, participação com ponto, juros com ponto ("TR + 4.0000% a.a.").
 */

type Formato = 'dinheiro' | 'percentual' | 'meses' | 'data' | 'texto'
type Escalar = Exclude<keyof ValoresSimulacao, 'proponentes' | 'perguntas'>

interface Campo {
	chave: Escalar
	formato: Formato
	obrigatorio: boolean
	/** O rótulo no bloco de cima (ou o único), sem os dois-pontos. */
	rotulo: string
	/** O repetido do bloco de baixo, usado quando o de cima falta ou vem vazio. */
	reserva?: string
	/** O valor pode quebrar em mais de uma linha. */
	multilinha?: boolean
}

/** Na ordem de `ValoresSimulacao`, que é a ordem de `naoEncontrados`. */
const CAMPOS: Campo[] = [
	{ chave: 'valorAvaliacao', formato: 'dinheiro', obrigatorio: true, rotulo: 'Valor de Avaliação' },
	{
		chave: 'valorUnidade',
		formato: 'dinheiro',
		obrigatorio: true,
		rotulo: 'Valor de Compra e Venda/Saldo Devedor Portabilidade',
	},
	{
		chave: 'valorFinanciado',
		formato: 'dinheiro',
		obrigatorio: true,
		rotulo: 'Valor do Financiamento/Empréstimo',
		reserva: 'Financiamento',
	},
	{
		chave: 'entrada',
		formato: 'dinheiro',
		obrigatorio: true,
		rotulo: 'Valor da Entrada',
		reserva: 'Entrada',
	},
	{ chave: 'subsidio', formato: 'dinheiro', obrigatorio: true, rotulo: 'Valor do Subsídio (Complemento)' },
	{
		chave: 'cotaMaximaPct',
		formato: 'percentual',
		obrigatorio: true,
		rotulo: 'Cota Máxima de Financiamento',
	},
	{
		chave: 'comprometimentoRendaPct',
		formato: 'percentual',
		obrigatorio: true,
		rotulo: 'Comprometimento da Renda',
	},
	{
		chave: 'prazoMeses',
		formato: 'meses',
		obrigatorio: true,
		rotulo: 'Prazo',
		reserva: 'Prazo de Amortização',
	},
	{ chave: 'prazoMaximoMeses', formato: 'meses', obrigatorio: false, rotulo: 'Prazo Máximo' },
	{
		chave: 'carenciaMeses',
		formato: 'meses',
		obrigatorio: false,
		rotulo: 'Prazo de Carência',
		reserva: 'Carência',
	},
	{
		chave: 'sistemaAmortizacao',
		formato: 'texto',
		obrigatorio: true,
		rotulo: 'Sistema de Amortização/Indexador',
		reserva: 'Sistema',
	},
	{ chave: 'seguradora', formato: 'texto', obrigatorio: false, rotulo: 'Seguradora' },
	{ chave: 'tipoPagamento', formato: 'texto', obrigatorio: false, rotulo: 'Tipo de Pagamento' },
	{ chave: 'parcelaEstimada', formato: 'dinheiro', obrigatorio: true, rotulo: '1ª Prestação' },
	{ chave: 'jurosNominais', formato: 'texto', obrigatorio: true, rotulo: 'Juros Nominais' },
	{ chave: 'jurosEfetivos', formato: 'texto', obrigatorio: true, rotulo: 'Juros Efetivos' },
	{
		chave: 'descontoJurosPct',
		formato: 'percentual',
		obrigatorio: false,
		rotulo: '% Desconto Taxa de Juros',
	},
	{ chave: 'tipoPessoa', formato: 'texto', obrigatorio: false, rotulo: 'Tipo de Pessoa' },
	{ chave: 'tipoFinanciamento', formato: 'texto', obrigatorio: false, rotulo: 'Tipo de Financiamento' },
	{ chave: 'cidade', formato: 'texto', obrigatorio: false, rotulo: 'Cidade' },
	{ chave: 'itemProduto', formato: 'texto', obrigatorio: true, rotulo: 'Item de Produto', multilinha: true },
	{ chave: 'rendaConsiderada', formato: 'dinheiro', obrigatorio: true, rotulo: 'Renda Bruta' },
	{ chave: 'prazoConstrucaoMeses', formato: 'meses', obrigatorio: false, rotulo: 'Prazo de Construção' },
	{ chave: 'dataSimulacao', formato: 'data', obrigatorio: true, rotulo: 'Data da Simulação' },
]

/**
 * Rótulos que existem no PDF e não são lidos: "Valor do Imóvel" é ambíguo entre avaliação e
 * compra e venda, e "Data de Nascimento" repete a tabela de proponentes. Entram na lista para os
 * itens deles não serem tomados por valor de outro rótulo.
 */
const IGNORADOS = ['Valor do Imóvel', 'Data de Nascimento']

/** O começo de cada pergunta, sem caixa. */
const PERGUNTA: Record<keyof PerguntasDaSimulacao, string> = {
	fgtsTresAnos: 'possui 3 anos de trabalho',
	subsidioAnterior: 'proponente ou o imóvel',
	relacionamentoCaixa: 'você tem ou gostaria de ter relacionamento',
	servidorPublico: 'algum dos participantes é servidor',
	creditoSalarioOuPrevidencia: 'você tem ou gostaria de ter crédito salário',
	maisDeUmComprador: 'possui mais de um comprador',
	loteAlienado: 'o lote onde a construção',
}

/** O "Y" de "Lido: X de Y campos" na C04: os escalares, a lista de proponentes e as sete perguntas. */
export const TOTAL_DE_CAMPOS = CAMPOS.length + 1 + PERGUNTAS.length

const TITULO = 'simulação - simula operação imobiliária'
const RESULTADO = 'resultado da simulação'
/** Tolerâncias, em pontos. */
const MESMA_LINHA = 4
const BORDA = 6
const ENTRE_FRAGMENTOS = 12
const ATE_O_VALOR = 15

const normal = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
const semDoisPontos = (s: string) => normal(s).replace(/\s*:$/, '')
const direita = (i: ItemDeTexto) => i.x + i.largura

interface Rotulo {
	chave: string
	itens: ItemDeTexto[]
	topo: number
	base: number
	borda: number
}

const CONHECIDOS = new Set(
	[...CAMPOS.flatMap(c => (c.reserva ? [c.rotulo, c.reserva] : [c.rotulo])), ...IGNORADOS].map(semDoisPontos),
)

/** Cada item que termina em ":", com até dois fragmentos logo acima, vira o rótulo conhecido mais longo. */
function acharRotulos(itens: readonly ItemDeTexto[]): Rotulo[] {
	const acima = (de: ItemDeTexto) =>
		itens
			.filter(
				a =>
					a !== de &&
					!a.str.trim().endsWith(':') &&
					Math.abs(direita(a) - direita(de)) <= BORDA &&
					a.y > de.y &&
					a.y - de.y <= ENTRE_FRAGMENTOS,
			)
			.sort((a, b) => a.y - b.y)[0]
	const rotulos: Rotulo[] = []
	for (const fim of itens.filter(i => i.str.trim().endsWith(':'))) {
		const um = acima(fim)
		const dois = um ? acima(um) : undefined
		const tentativas = [[fim], um && [um, fim], um && dois && [dois, um, fim]].filter(
			Boolean,
		) as ItemDeTexto[][]
		const casado = tentativas
			.map(partes => ({ partes, chave: semDoisPontos(partes.map(p => p.str).join(' ')) }))
			.filter(t => CONHECIDOS.has(t.chave))
			.at(-1)
		if (!casado) continue
		rotulos.push({
			chave: casado.chave,
			itens: casado.partes,
			topo: (casado.partes[0] as ItemDeTexto).y,
			base: fim.y,
			borda: Math.max(...casado.partes.map(direita)),
		})
	}
	return rotulos
}

/**
 * O pdf.js junta num item só o que está colado na mesma linha: dependendo de como o PDF foi gerado,
 * rótulo e valor chegam como "Valor de Avaliação: R$ 185.000,00". O item que começa por um rótulo
 * conhecido (ou pelo fim de um que quebra linha) é separado aqui, e o valor fica anexado ao rótulo.
 * A largura do pedaço do rótulo é estimada pela proporção de caracteres.
 */
function separar(itens: readonly ItemDeTexto[]): { itens: ItemDeTexto[]; anexos: Map<ItemDeTexto, string> } {
	const ehRotulo = (k: string) => CONHECIDOS.has(k) || [...CONHECIDOS].some(c => c.endsWith(` ${k}`))
	const anexos = new Map<ItemDeTexto, string>()
	const separados = itens.map(item => {
		const m = /^(.*?:)\s+(\S.*)$/.exec(item.str.trim())
		if (!m || !ehRotulo(semDoisPontos(m[1] as string))) return item
		const rotulo = {
			str: m[1] as string,
			x: item.x,
			y: item.y,
			largura: (item.largura * (m[1] as string).length) / item.str.trimEnd().length,
		}
		anexos.set(rotulo, (m[2] as string).trim())
		return rotulo
	})
	return { itens: separados, anexos }
}

/** O texto à direita do rótulo, na faixa de y dele; `null` quando o PDF traz o rótulo vazio. */
function valorDe(
	r: Rotulo,
	itens: readonly ItemDeTexto[],
	deRotulo: Set<ItemDeTexto>,
	rotulos: Rotulo[],
	anexos: Map<ItemDeTexto, string>,
	multilinha: boolean,
): string | null {
	const livre = (i: ItemDeTexto) => !deRotulo.has(i)
	/** Na mesma linha, o valor vai até o próximo rótulo (o da outra coluna). */
	const linha = (base: ItemDeTexto) => {
		const limite = Math.min(
			...[...deRotulo].filter(i => Math.abs(i.y - base.y) <= BORDA && i.x > base.x).map(i => i.x),
		)
		return itens
			.filter(i => livre(i) && Math.abs(i.y - base.y) <= 2 && i.x >= base.x && i.x < limite)
			.sort((a, b) => a.x - b.x)
			.map(i => i.str.trim())
			.join(' ')
	}

	const anexo = anexos.get(r.itens.at(-1) as ItemDeTexto)
	const partes: string[] = []
	let y: number
	if (anexo !== undefined) {
		partes.push(anexo)
		y = r.base
	} else {
		const meio = (r.topo + r.base) / 2
		const primeiro = itens
			.filter(
				i =>
					livre(i) &&
					i.y >= r.base - MESMA_LINHA &&
					i.y <= r.topo + MESMA_LINHA &&
					i.x >= r.borda - MESMA_LINHA &&
					i.x <= r.borda + ATE_O_VALOR,
			)
			.sort((a, b) => Math.abs(a.y - meio) - Math.abs(b.y - meio))[0]
		if (!primeiro) return null
		partes.push(linha(primeiro))
		y = primeiro.y
	}

	if (multilinha) {
		/** As linhas de baixo, na coluna do valor, até o próximo rótulo da mesma coluna. */
		const proximo = Math.max(
			...rotulos
				.filter(o => o !== r && Math.abs(o.borda - r.borda) <= BORDA && o.topo < r.base)
				.map(o => o.topo),
		)
		for (;;) {
			const seguinte = itens
				.filter(
					i =>
						livre(i) &&
						i.x >= r.borda - 2 * BORDA &&
						i.x <= r.borda + ATE_O_VALOR &&
						i.y < y &&
						y - i.y <= ENTRE_FRAGMENTOS + 2 &&
						i.y > proximo + 2,
				)
				.sort((a, b) => b.y - a.y)[0]
			if (!seguinte) break
			partes.push(linha(seguinte))
			y = seguinte.y
		}
	}
	return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const DINHEIRO = /^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})$/
const PERCENTUAL = /^(\d{1,3})(?:[,.](\d{1,2}))?\s*%$/
const MESES = /^(\d{1,3})(?:\s*meses?)?$/i
const DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/

/** Converte pelo formato; `undefined` quando o texto não tem o formato esperado. */
function converter(texto: string, formato: Formato): string | number | undefined {
	switch (formato) {
		case 'dinheiro': {
			const m = DINHEIRO.exec(texto)
			return m ? `${(m[1] as string).replaceAll('.', '')}.${m[2]}` : undefined
		}
		case 'percentual': {
			const m = PERCENTUAL.exec(texto)
			const n = m ? Number(`${m[1]}.${m[2] ?? '0'}`) : Number.NaN
			return n >= 0 && n <= 100 ? n.toFixed(2) : undefined
		}
		case 'meses': {
			const m = MESES.exec(texto)
			return m ? Number(m[1]) : undefined
		}
		case 'data': {
			const m = DATA.exec(texto)
			return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined
		}
		case 'texto':
			return texto.length >= 1 && texto.length <= 120 ? texto : undefined
	}
}

function proponentesDe(itens: readonly ItemDeTexto[]): ValoresSimulacao['proponentes'] | undefined {
	const mesmaLinha = (a: ItemDeTexto, b: ItemDeTexto) => Math.abs(a.y - b.y) <= 2
	const cabecalho = itens.find(
		i =>
			normal(i.str) === 'data de nascimento' &&
			itens.some(o => normal(o.str) === 'renda individual' && mesmaLinha(o, i)),
	)
	if (!cabecalho) return undefined
	const fim = itens.find(i => /item\(ns\) encontrado\(s\)/i.test(i.str) && i.y < cabecalho.y)
	const abaixo = itens.filter(i => i.y < cabecalho.y - 2 && (!fim || i.y > fim.y + 2))
	const linhas = [...new Set(abaixo.map(i => Math.round(i.y)))].sort((a, b) => b - a)
	const lidos: ValoresSimulacao['proponentes'] = []
	for (const y of linhas) {
		const textos = abaixo.filter(i => Math.abs(i.y - y) <= 2).map(i => i.str.trim())
		const nascimento = textos.map(t => converter(t, 'data')).find(Boolean) as string | undefined
		const renda = textos.map(t => converter(t, 'dinheiro')).find(Boolean) as string | undefined
		const participacaoPct = textos.map(t => converter(t, 'percentual')).find(Boolean) as string | undefined
		if (!nascimento && !renda && !participacaoPct) continue
		// Linha pela metade é leitura errada, não proponente: o correspondente completa à mão.
		if (!nascimento || !renda || !participacaoPct) return undefined
		lidos.push({ nascimento, renda, participacaoPct })
	}
	return lidos.length ? lidos : undefined
}

function perguntasDe(itens: readonly ItemDeTexto[]): Partial<PerguntasDaSimulacao> {
	const ancoras = PERGUNTAS.map(p => ({
		p,
		item: itens.find(i => normal(i.str).startsWith(PERGUNTA[p])),
	}))
	const respostas = itens.filter(i => /^(sim|não)$/i.test(i.str.trim()))
	const lidas: Partial<PerguntasDaSimulacao> = {}
	for (const { p, item } of ancoras) {
		if (!item) continue
		const proxima = Math.max(
			-Infinity,
			...ancoras.filter(a => a.item && a.item.y < item.y).map(a => (a.item as ItemDeTexto).y),
		)
		const resposta = respostas
			.filter(r => r.x > item.x && r.y <= item.y + MESMA_LINHA && r.y > proxima + MESMA_LINHA)
			.sort((a, b) => b.y - a.y)[0]
		if (resposta) lidas[p] = /^sim$/i.test(resposta.str.trim())
	}
	return lidas
}

/** Lê os itens da página 1. Lança `PDF_NAO_RECONHECIDO` quando não acha o título do simulador. */
export function lerItens(originais: readonly ItemDeTexto[]): LeituraDaSimulacao {
	const texto = normal(originais.map(i => i.str).join(' '))
	if (!texto.includes(TITULO) || !texto.includes(RESULTADO))
		throw new BaseError<ApplicationErrors>('PDF_NAO_RECONHECIDO', { motivo: 'título' })

	const { itens, anexos } = separar(originais)
	const rotulos = acharRotulos(itens)
	const deRotulo = new Set(rotulos.flatMap(r => r.itens))
	const campos: CamposLidos = {}
	const naoEncontrados: string[] = []

	for (const c of CAMPOS) {
		let achado: { valor: string | number | null } | undefined
		for (const nome of [c.rotulo, c.reserva].filter(Boolean) as string[]) {
			const r = rotulos.find(o => o.chave === semDoisPontos(nome))
			if (!r) continue
			const bruto = valorDe(r, itens, deRotulo, rotulos, anexos, c.multilinha ?? false)
			const valor = bruto === null ? undefined : converter(bruto, c.formato)
			if (valor !== undefined) {
				achado = { valor }
				break
			}
			// Opcional que o PDF traz vazio é nulo; o de baixo ainda pode ter o valor.
			if (bruto === null && !c.obrigatorio) achado ??= { valor: null }
		}
		if (achado) (campos as Record<string, unknown>)[c.chave] = achado.valor
		else naoEncontrados.push(c.chave)
	}

	const proponentes = proponentesDe(itens)
	if (proponentes) campos.proponentes = proponentes
	else naoEncontrados.push('proponentes')

	const perguntas = perguntasDe(itens)
	campos.perguntas = perguntas
	for (const p of PERGUNTAS) if (perguntas[p] === undefined) naoEncontrados.push(`perguntas.${p}`)

	return { campos, naoEncontrados }
}

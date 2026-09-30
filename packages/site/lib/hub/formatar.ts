/**
 * Texto das telas do Hub a partir do dado que a API devolve. A API manda `Date` e decimal;
 * como isso vira "há 3 h" ou "R$ 342.000" é decisão de apresentação, e fica aqui.
 */

const MIN = 60 * 1000
const HORA = 60 * MIN
const DIA = 24 * HORA

/** "há 20 min", "há 3 h", "há 2 d". */
export function tempoDesde(instante: Date, agora = new Date()): string {
	const passou = agora.getTime() - instante.getTime()
	if (passou < MIN) return 'agora'
	if (passou < HORA) return `há ${Math.floor(passou / MIN)} min`
	if (passou < DIA) return `há ${Math.floor(passou / HORA)} h`
	return `há ${Math.floor(passou / DIA)} d`
}

/**
 * Só o número de "tempoDesde", para colunas onde o pen escreve "2 d". Numa frase ("o mais antigo há
 * 3 dias"), o pen escreve o dia por extenso: `esperaDesde`.
 */
export function duracaoDesde(instante: Date, agora = new Date()): string {
	return tempoDesde(instante, agora).replace(/^há /, '')
}

/**
 * "há 20 min", "há 5 h", "há 1 dia", "há 2 dias" — a espera na fila do corretor (B01), onde o
 * pen escreve o dia por extenso em vez do "2 d" das colunas de tabela.
 */
export function esperaDesde(instante: Date, agora = new Date()): string {
	const passou = agora.getTime() - instante.getTime()
	if (passou < MIN) return 'agora'
	if (passou < HORA) return `há ${Math.floor(passou / MIN)} min`
	if (passou < DIA) return `há ${Math.floor(passou / HORA)} h`
	const dias = Math.floor(passou / DIA)
	return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`
}

/** "Setembro de 2026", no mês civil de Fortaleza. */
export function mesPorExtenso(instante: Date): string {
	const texto = new Intl.DateTimeFormat('pt-BR', {
		month: 'long',
		year: 'numeric',
		timeZone: 'America/Fortaleza',
	}).format(instante)
	return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** "R$ 342.000"; com centavos só quando há centavos. */
export function dinheiro(decimal: string): string {
	const valor = Number(decimal)
	const redondo = Number.isInteger(valor)
	return new Intl.NumberFormat('pt-BR', {
		style: 'currency',
		currency: 'BRL',
		minimumFractionDigits: redondo ? 0 : 2,
		maximumFractionDigits: redondo ? 0 : 2,
	})
		.format(valor)
		.replace(/ /g, ' ')
}

/** "GP" para "Gabriel Fernandes Paiva". */
export function iniciais(nome: string): string {
	const partes = nome.trim().split(/\s+/).filter(Boolean)
	if (partes.length === 0) return '?'
	if (partes.length === 1) return (partes[0] as string).slice(0, 2).toUpperCase()
	return `${(partes[0] as string)[0]}${(partes[partes.length - 1] as string)[0]}`.toUpperCase()
}

const FORTALEZA = 'America/Fortaleza'

/** "12/08", no dia civil de Fortaleza. */
export function diaMes(instante: Date): string {
	return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FORTALEZA }).format(
		instante,
	)
}

/**
 * "hoje", "amanhã" ou "24/09": o dia de um compromisso visto do dia civil de Fortaleza. É o que a
 * fila do corretor escreve na visita que já tem hora marcada.
 */
export function diaRelativo(instante: Date, agora = new Date()): string {
	const hoje = diaCivil(agora)
	if (diaCivil(instante) === hoje) return 'hoje'
	if (diaCivil(instante) === diaCivil(new Date(agora.getTime() + 24 * HORA))) return 'amanhã'
	return diaMes(instante)
}

/** "2026-09-21": o dia civil de Fortaleza, comparável como texto. */
function diaCivil(quando: Date): string {
	return new Intl.DateTimeFormat('en-CA', {
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		timeZone: FORTALEZA,
	}).format(quando)
}

/**
 * "desde hoje", "há 1 dia", "há 11 dias": quanto tempo algo está parado numa etapa, em dias civis de
 * Fortaleza. No mesmo dia não há "há 0 dias"; no dia seguinte já é "há 1 dia", mesmo com menos de 24 h.
 */
export function diasNaEtapa(desde: Date, agora = new Date()): string {
	const dias = Math.round((Date.parse(diaCivil(agora)) - Date.parse(diaCivil(desde))) / DIA)
	if (dias <= 0) return 'desde hoje'
	return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`
}

/** "12/08/2026", no dia civil de Fortaleza. */
export function data(instante: Date): string {
	return new Intl.DateTimeFormat('pt-BR', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: FORTALEZA,
	}).format(instante)
}

/** "14:32", em Fortaleza. */
export function hora(instante: Date): string {
	return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FORTALEZA }).format(
		instante,
	)
}

/** "20/08/2026 · 14:32", em Fortaleza. */
export function dataHora(instante: Date): string {
	return `${data(instante)} · ${hora(instante)}`
}

/** "1,4 MB", "244 KB". */
export function tamanhoDeArquivo(bytes: number): string {
	const kb = bytes / 1024
	if (kb < 1024) return `${Math.round(kb)} KB`
	return `${(kb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
}

/**
 * O valor que a pessoa digitou ("R$ 342.000", "1.847,50", "342000.50") como o decimal que a API
 * espera ("342000.00"). Com vírgula, ela é o centavo e o ponto é milhar, como se escreve no Brasil.
 * Sem vírgula, o ponto é milhar só separando grupos de três ("342.000"); com uma ou duas casas depois
 * dele, é o centavo, como a metragem lê (anexo B, item 40: "342000.50" virava R$ 34.200.050,00).
 * null se não é número ou se é ambíguo ("342.000.50").
 */
export function decimalDigitado(texto: string): string | null {
	const semMoeda = texto.replace(/[R$\s]/g, '')
	const limpo = semMoeda.includes(',')
		? semMoeda.replace(/\./g, '').replace(',', '.')
		: /^\d{1,3}(\.\d{3})+$/.test(semMoeda)
			? semMoeda.replace(/\./g, '')
			: semMoeda
	if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null
	return Number(limpo).toFixed(2)
}

/** "5,5%" para o "5.50" da API: com vírgula e sem os zeros à direita. Só texto, sem conta. */
export function percentual(decimal: string): string {
	const [inteiro = '0', casas = ''] = decimal.split('.')
	const decimais = casas.replace(/0+$/, '')
	return `${inteiro}${decimais ? `,${decimais}` : ''}%`
}

/**
 * O percentual digitado ("5", "5,5", "5.50", "5,5%") como a API espera ("5.50"). null fora de 0,01 a
 * 100 ou com mais de duas casas: a mesma regra de `percentualNormalizado` da API (task 70), que um
 * teste compara. Sem ponto flutuante: a conta é em centésimos inteiros.
 */
export function percentualDigitado(texto: string): string | null {
	const limpo = texto.replace(/[\s%]/g, '').replace(',', '.')
	if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpo)) return null
	const [inteiro = '0', casas = ''] = limpo.split('.')
	const centesimos = Number(inteiro) * 100 + Number(casas.padEnd(2, '0'))
	if (centesimos <= 0 || centesimos > 10000) return null
	return `${Number(inteiro)}.${casas.padEnd(2, '0')}`
}

/** Nenhuma data que o Hub pede (pedido, envio, retorno, simulação) é anterior a esta. */
export const PRIMEIRO_ANO_DIGITAVEL = 2000

/**
 * "03/09/2026" como instante: meio-dia daquele dia em Fortaleza (UTC−3, sem horário de verão),
 * longe da virada do dia em qualquer fuso do país. null se a data não existe ou é anterior a 2000 —
 * `Date.UTC` leria "0026" como 1926, e o erro de digitação passaria como outra data.
 */
export function dataDigitada(texto: string): Date | null {
	const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim())
	if (!partes) return null
	const [, dia, mes, ano] = partes.map(Number) as [number, number, number, number]
	if (ano < PRIMEIRO_ANO_DIGITAVEL) return null
	const instante = new Date(Date.UTC(ano, mes - 1, dia, 15))
	return instante.getUTCFullYear() === ano &&
		instante.getUTCDate() === dia &&
		instante.getUTCMonth() === mes - 1
		? instante
		: null
}

/** "A", "A e B", "A, B e C": a lista numa frase, com o "e" só antes do último. */
export function listaPorExtenso(itens: readonly string[]): string {
	if (itens.length < 2) return itens[0] ?? ''
	return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`
}

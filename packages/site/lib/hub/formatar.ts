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

/** Só o número de "tempoDesde", para colunas onde o pen escreve "2 d". */
export function duracaoDesde(instante: Date, agora = new Date()): string {
	return tempoDesde(instante, agora).replace(/^há /, '')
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

/** "12/08/2026", no dia civil de Fortaleza. */
export function data(instante: Date): string {
	return new Intl.DateTimeFormat('pt-BR', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: FORTALEZA,
	}).format(instante)
}

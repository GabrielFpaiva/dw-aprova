/**
 * A escala de texto e espaçamento do Hub (spec 2026-09-25-escala-tipografia-espacamento-hub).
 * `antes` é o valor que o desenho usava em px; `depois`, o da escala moderada. Os tokens têm o
 * mesmo nome no pen ($texto-3) e no CSS (var(--texto-3)). Esta tabela é a única fonte: o site e
 * os scripts de `scripts/escala` leem daqui.
 */
export interface Degrau {
	token: string
	antes: number
	depois: number
}

export type Modo = 'antes' | 'depois'

const degraus = (prefixo: string, pares: [number, number][]): readonly Degrau[] =>
	pares.map(([antes, depois], i) => ({ token: `${prefixo}-${i + 1}`, antes, depois }))

export const TEXTO = degraus('texto', [
	[12, 14],
	[13, 15],
	[14, 16],
	[15, 17],
	[16, 18],
	[17, 19],
	[18, 20],
	[19, 21],
	[20, 22],
	[21, 23],
	[23, 26],
	[24, 27],
	[26, 29],
	[30, 33],
	[34, 37],
	[36, 40],
])

export const ESPACO = degraus('espaco', [
	[8, 6],
	[10, 8],
	[11, 8],
	[12, 9],
	[13, 10],
	[14, 11],
	[15, 11],
	[16, 12],
	[18, 14],
	[20, 15],
	[22, 17],
	[24, 18],
	[26, 20],
	[28, 21],
	[30, 23],
	[32, 24],
])

const variavel = (tabela: readonly Degrau[], nome: string) => (px: number) => {
	const degrau = tabela.find(d => d.antes === px)
	if (!degrau) throw new Error(`${px}px não está na escala de ${nome}`)
	return `var(--${degrau.token})`
}

/** O espaçamento do desenho (px de antes) como variável do Hub. */
export const espaco = variavel(ESPACO, 'espaço')
/** O tamanho de texto do desenho (px de antes) como variável do Hub. */
export const texto = variavel(TEXTO, 'texto')

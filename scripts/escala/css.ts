// Tokeniza o CSS do Hub pela tabela de packages/site/lib/hub/escala.ts. Só olha declarações de
// font-size, gap, padding e margin (que o site usa onde o pen tem gap); dentro delas, só troca o
// px que é `antes` de algum degrau.
import { type Degrau, ESPACO, type Modo, TEXTO } from '../../packages/site/lib/hub/escala'

const DECLARACAO =
	/^(\s*)(font-size|gap|row-gap|column-gap|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?)(\s*:\s*)([^;]+);/gm
const PX = /(?<![-\w])(\d+)px\b/g

const mapa = (tabela: readonly Degrau[]) => new Map(tabela.map(d => [d.antes, d.token]))
const DE_TEXTO = mapa(TEXTO)
const DE_ESPACO = mapa(ESPACO)
const tabelaDa = (propriedade: string) => (propriedade === 'font-size' ? DE_TEXTO : DE_ESPACO)

export function tokenizarCss(css: string): { saida: string; trocas: number } {
	let trocas = 0
	const saida = css.replace(DECLARACAO, (_linha, recuo, propriedade, doisPontos, valor: string) => {
		const tabela = tabelaDa(propriedade)
		const novo = valor.replace(PX, (px, numero) => {
			const token = tabela.get(Number(numero))
			if (!token) return px
			trocas++
			return `var(--${token})`
		})
		return `${recuo}${propriedade}${doisPontos}${novo};`
	})
	return { saida, trocas }
}

export function sobrasNoCss(css: string): string[] {
	const sobras: string[] = []
	for (const [, , propriedade, , valor] of css.matchAll(DECLARACAO)) {
		const tabela = tabelaDa(propriedade as string)
		if ([...(valor as string).matchAll(PX)].some(([, n]) => tabela.has(Number(n))))
			sobras.push(`${propriedade}: ${valor}`)
	}
	return sobras
}

const INICIO = '/* escala:inicio */'
const FIM = '/* escala:fim */'

export function blocoDeTokens(modo: Modo): string {
	const linhas = [...TEXTO, ...ESPACO].map(d => `\t--${d.token}: ${d[modo]}px;`)
	return [
		`\t${INICIO}`,
		'\t/* Gerado por `bun escala`, a partir de packages/site/lib/hub/escala.ts. Não editar à mão. */',
		...linhas,
		`\t${FIM}`,
	].join('\n')
}

export function gravarBlocoDeTokens(tokensCss: string, modo: Modo): string {
	const bloco = blocoDeTokens(modo)
	const inicio = tokensCss.indexOf(`\t${INICIO}`)
	if (inicio >= 0) {
		const fim = tokensCss.indexOf(FIM, inicio) + FIM.length
		return tokensCss.slice(0, inicio) + bloco + tokensCss.slice(fim)
	}
	const raiz = tokensCss.indexOf(':root {')
	const fecha = tokensCss.indexOf('\n}', raiz)
	return `${tokensCss.slice(0, fecha)}\n${bloco}${tokensCss.slice(fecha)}`
}

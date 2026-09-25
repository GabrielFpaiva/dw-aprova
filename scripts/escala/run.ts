// bun escala tokenizar   troca valor por token no pen e no CSS, com os valores de hoje (nada muda na tela)
// bun escala escalar     grava os valores novos da escala nas variáveis (pen e tokens.css)
//
// Os dois escrevem o design/dw-hub.pen, então recusam rodar com o app Pen aberto: o Pen só grava
// com Save manual e sobrescreveria o arquivo com o documento que tem em memória.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { type Modo, TEXTO } from '../../packages/site/lib/hub/escala'
import { gravarBlocoDeTokens, sobrasNoCss, tokenizarCss } from './css'
import { gravarVariaveis, type Pen, serializarPen, sobrasNoPen, tokenizarPen } from './pen'

export const PEN = 'design/dw-hub.pen'
export const TOKENS_CSS = 'packages/site/app/dwhub/tokens.css'
export const ARQUIVOS_CSS = [
	'packages/site/components/hub/catalogo.css',
	'packages/site/app/dwhub/(protegido)/hub.css',
	'packages/site/app/dwhub/login/login.css',
	'packages/site/app/dwhub/duas-etapas/duas-etapas.css',
	'packages/site/app/dwhub/recuperar-senha/recuperar-senha.css',
	'packages/site/app/dwhub/convite/[token]/convite.css',
	'packages/site/app/dwhub/sem-permissao/sem-permissao.css',
	'packages/site/app/dwhub/components/auth-layout.css',
]

export interface Arquivos {
	ler(caminho: string): string
	gravar(caminho: string, conteudo: string): void
}

export interface Relatorio {
	trocasCss: number
	trocasPen: number
}

/** A escala em vigor, lida das variáveis do pen: tokenizar de novo não pode desfazer um `escalar`. */
function modoAtual(pen: Pen): Modo {
	return pen.variables?.['texto-1']?.value === TEXTO[0]?.depois ? 'depois' : 'antes'
}

export function tokenizar(fs: Arquivos): Relatorio {
	const pen = JSON.parse(fs.ler(PEN)) as Pen
	const modo = modoAtual(pen)
	let trocasCss = 0
	for (const caminho of ARQUIVOS_CSS) {
		const { saida, trocas } = tokenizarCss(fs.ler(caminho))
		trocasCss += trocas
		fs.gravar(caminho, saida)
	}
	fs.gravar(TOKENS_CSS, gravarBlocoDeTokens(fs.ler(TOKENS_CSS), modo))
	const trocasPen = tokenizarPen(pen)
	gravarVariaveis(pen, modo)
	fs.gravar(PEN, serializarPen(pen))
	return { trocasCss, trocasPen }
}

export function escalar(fs: Arquivos): Relatorio {
	const pen = JSON.parse(fs.ler(PEN)) as Pen
	const sobrasCss = ARQUIVOS_CSS.flatMap(caminho => sobrasNoCss(fs.ler(caminho)))
	if (!pen.variables?.['texto-1'] || sobrasNoPen(pen) > 0 || sobrasCss.length > 0)
		throw new Error('há valor solto da escala no pen ou no CSS: rode `bun escala tokenizar` antes')
	gravarVariaveis(pen, 'depois')
	fs.gravar(TOKENS_CSS, gravarBlocoDeTokens(fs.ler(TOKENS_CSS), 'depois'))
	fs.gravar(PEN, serializarPen(pen))
	return { trocasCss: 0, trocasPen: 0 }
}

export function penAberto(): boolean {
	return spawnSync('pgrep', ['-f', 'Pen.app/Contents/MacOS/Pen']).status === 0
}

if (import.meta.main) {
	const comando = Bun.argv[2]
	const acoes = { tokenizar, escalar } as const
	if (comando !== 'tokenizar' && comando !== 'escalar') {
		console.error('uso: bun escala tokenizar | escalar')
		process.exit(2)
	}
	if (penAberto()) {
		console.error('O app Pen está aberto. Feche sem salvar (Cmd+Q, "Don\'t Save") e rode de novo.')
		process.exit(1)
	}
	const disco: Arquivos = { ler: p => readFileSync(p, 'utf8'), gravar: (p, c) => writeFileSync(p, c) }
	const relatorio = acoes[comando](disco)
	console.log(`${comando}: ${relatorio.trocasCss} trocas no CSS, ${relatorio.trocasPen} no pen`)
}

import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Guarda o glossário do Hub (task 05, entrega 2 — `2026-09-28-hub-glossario-design.md`): nenhum
 * texto visível pode voltar a dizer "Caixa" (o certo é "banco") ou "administrador" / "admin" /
 * "administração" / "administrativ*" (o certo é "Gerente"), nem "Dono", o nome do papel até a task 59. Olha só texto de JSX e string literal
 * fora de comentário, em `components/hub`, `app/dwhub` e `lib/hub` — não em `*.stories.*` nem
 * `*.test.*`, que não são o que o usuário vê.
 */

const RAIZ = join(import.meta.dir, '..', '..')

const ALVOS: { dir: string; ext: string }[] = [
	{ dir: join(RAIZ, 'components', 'hub'), ext: '.tsx' },
	{ dir: join(RAIZ, 'app', 'dwhub'), ext: '.tsx' },
	{ dir: join(RAIZ, 'lib', 'hub'), ext: '.ts' },
]

function listarArquivos(dir: string, ext: string): string[] {
	const arquivos: string[] = []
	for (const entrada of readdirSync(dir)) {
		const caminho = join(dir, entrada)
		const info = statSync(caminho)
		if (info.isDirectory()) {
			arquivos.push(...listarArquivos(caminho, ext))
			continue
		}
		if (!entrada.endsWith(ext)) continue
		if (entrada.includes('.test.') || entrada.includes('.stories.')) continue
		arquivos.push(caminho)
	}
	return arquivos
}

/**
 * Tira comentário de linha (`//…`), de bloco (`/* … *\/`, o que cobre o `{/* … *\/}` do JSX
 * também) sem mexer no que está dentro de string — senão uma URL com `//` sumiria junto.
 */
function semComentarios(fonte: string): string {
	let saida = ''
	let i = 0
	let aspa: string | null = null
	while (i < fonte.length) {
		const c = fonte[i]
		const c2 = fonte[i + 1]
		if (aspa) {
			saida += c
			if (c === '\\') {
				saida += fonte[i + 1] ?? ''
				i += 2
				continue
			}
			if (c === aspa) aspa = null
			i++
			continue
		}
		if (c === "'" || c === '"' || c === '`') {
			aspa = c
			saida += c
			i++
			continue
		}
		if (c === '/' && c2 === '/') {
			while (i < fonte.length && fonte[i] !== '\n') i++
			continue
		}
		if (c === '/' && c2 === '*') {
			i += 2
			while (i < fonte.length && !(fonte[i] === '*' && fonte[i + 1] === '/')) {
				if (fonte[i] === '\n') saida += '\n'
				i++
			}
			i += 2
			continue
		}
		saida += c
		i++
	}
	return saida
}

interface Candidato {
	texto: string
	indice: number
}

const REGEX_STRING = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g
// Só conta como texto de JSX o que vem logo depois de um '>' de fechamento de tag — nunca de um
// `=>` de arrow function nem de um `<Generic>` de tipo, que também usam '>' mas não abrem tela.
const REGEX_TEXTO_JSX = /(?<!=)>([^<>{}]+)</g
// Um `${...}` dentro de template literal é código (o valor que ele produz é que aparece na tela,
// não o nome da variável) — tira antes de procurar a palavra proibida.
const REGEX_INTERPOLACAO = /\$\{[^}]*\}/g
// Texto de JSX que começa com pontuação de código (parêntese, chave, igual, ponto e vírgula…) é
// sinal de que o '>' que abriu o trecho era de arrow function ou de generics, não de tag.
const REGEX_COMECA_COMO_CODIGO = /^[(){}=;,.:?[\]<>/\\+*&|!%^~`$]/

/** As strings (sem aspas) e os textos de JSX de um arquivo já sem comentário. */
function candidatos(fonte: string): Candidato[] {
	const achados: Candidato[] = []
	for (const m of fonte.matchAll(REGEX_STRING)) {
		const bruto = m[0]
		achados.push({ texto: bruto.slice(1, -1), indice: (m.index ?? 0) + 1 })
	}
	for (const m of fonte.matchAll(REGEX_TEXTO_JSX)) {
		const texto = m[1] ?? ''
		if (!texto.trim()) continue
		if (REGEX_COMECA_COMO_CODIGO.test(texto.trim())) continue
		achados.push({ texto, indice: (m.index ?? 0) + 1 })
	}
	return achados
}

/** Import/require: `import X from '...'`, `import('...')`, `require('...')` — não é rótulo. */
function ehEspecificadorDeImport(fonte: string, indice: number): boolean {
	const antes = fonte.slice(0, indice).trimEnd()
	return /\bfrom$/.test(antes) || /\bimport\($/.test(antes) || /\brequire\($/.test(antes)
}

/**
 * Id em maiúsculas (`ADMINISTRADORES`), caminho (`/hub/...`), e-mail e identificador em camelCase
 * (`aguardandoCaixa`, `relacionamentoCaixa`: chave interna, não rótulo) não são texto de tela.
 */
function ehIdentificadorOuCaminho(texto: string): boolean {
	const t = semInterpolacoes(texto).trim()
	if (/^[A-Z0-9_]+$/.test(t)) return true
	if (t.startsWith('/')) return true
	if (t.includes('@')) return true
	if (/^[A-Za-z_$][\w$]*$/.test(t) && /[a-z][A-Z]/.test(t)) return true
	return false
}

function semInterpolacoes(texto: string): string {
	return texto.replace(REGEX_INTERPOLACAO, ' ')
}

function numeroDaLinha(fonte: string, indice: number): number {
	let linha = 1
	for (let i = 0; i < indice; i++) if (fonte[i] === '\n') linha++
	return linha
}

/**
 * O termo proibido e o certo. Além de "Caixa" e "administrador", os nomes que a varredura de textos
 * (anexo B, itens 53 e o P2 do N4) unificou e que não podem voltar:
 * - "Abrir negociação" era ver (D01) e criar (B16/B10): criar é "Iniciar negociação", abrir a que
 *   existe é "Ver negociação".
 * - "Convidar pessoa" e "Convidar usuário" eram o mesmo diálogo: fica "Convidar usuário", do pen.
 * - "30 minutos" no link de recuperação de senha: o `otp_expiry` do Supabase é 3600 s, 1 hora.
 */
const TERMOS_PROIBIDOS: { regex: RegExp; certo: string }[] = [
	// Task 33: "Caixa Econômica Federal" é o nome do banco na lista do envio (`BANCOS`), ao lado dos
	// outros quatro; o proibido é "Caixa" no lugar de "banco".
	{ regex: /Caixa(?! Econômica Federal)/, certo: 'banco' },
	{ regex: /admin\w*/i, certo: 'Gerente' },
	// Task 59: o papel. Com maiúscula e palavra inteira — "dono da carteira" (quem responde pelo
	// cliente) e "abandono" não são o papel.
	{ regex: /\bDonos?\b/, certo: 'Gerente' },
	{ regex: /Abrir negociação/, certo: 'Iniciar negociação (criar) ou Ver negociação (abrir)' },
	{ regex: /Convidar pessoa/, certo: 'Convidar usuário' },
	{ regex: /30 minutos/, certo: '1 hora' },
]

interface Violacao {
	arquivo: string
	linha: number
	texto: string
	termo: string
}

function violacoesDoArquivo(caminho: string): Violacao[] {
	const original = readFileSync(caminho, 'utf-8')
	const semComentario = semComentarios(original)
	const relativo = caminho.slice(RAIZ.length + 1)
	const violacoes: Violacao[] = []
	for (const { texto, indice } of candidatos(semComentario)) {
		if (ehEspecificadorDeImport(semComentario, indice)) continue
		if (ehIdentificadorOuCaminho(texto)) continue
		const semExpressao = semInterpolacoes(texto)
		const achado = TERMOS_PROIBIDOS.map(t => semExpressao.match(t.regex)?.[0]).find(Boolean)
		if (achado)
			violacoes.push({
				arquivo: relativo,
				linha: numeroDaLinha(semComentario, indice),
				texto,
				termo: achado,
			})
	}
	return violacoes
}

describe('hub · glossário (Caixa, administrador, Dono e os nomes unificados fora do texto visível)', () => {
	it('"Caixa" sozinha continua proibida; o nome do banco na lista do envio, não (task 33)', () => {
		const caixa = TERMOS_PROIBIDOS[0]?.regex as RegExp
		expect(caixa.test('Enviado à Caixa')).toBe(true)
		expect(caixa.test('Caixa Econômica')).toBe(true)
		expect(caixa.test('Caixa Econômica Federal')).toBe(false)
	})

	it('nenhum arquivo de tela usa "Caixa", a família de "administrador", "Dono" ou um nome já unificado', () => {
		const arquivos = ALVOS.flatMap(({ dir, ext }) => listarArquivos(dir, ext))
		const violacoes = arquivos.flatMap(violacoesDoArquivo)
		const relatorio = violacoes
			.map(v => {
				const certo = TERMOS_PROIBIDOS.find(t => t.regex.test(v.termo))?.certo
				return `${v.arquivo}:${v.linha} — "${v.texto.trim()}" (contém "${v.termo}"; use ${certo})`
			})
			.join('\n')
		expect(violacoes, `\n${relatorio}`).toEqual([])
	})
})

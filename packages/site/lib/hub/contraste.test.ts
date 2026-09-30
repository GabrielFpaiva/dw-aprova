import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Contraste do texto do Hub (anexo B da supertask de 29/09, item 67): o `--text-muted` media 3,09:1
 * sobre o branco e o selo "warn" 3,1:1 sobre o seu fundo. Texto pequeno pede 4,5:1 (WCAG AA).
 * Lê os tokens e o catálogo do disco para o teste valer o que a tela usa.
 */

const raiz = join(import.meta.dir, '../..')
const tokens = readFileSync(join(raiz, 'app/dwhub/tokens.css'), 'utf8')
const catalogo = readFileSync(join(raiz, 'components/hub/catalogo.css'), 'utf8')

function token(nome: string): string {
	const achado = tokens.match(new RegExp(`--${nome}:\\s*(#[0-9a-fA-F]{6});`))
	if (!achado?.[1]) throw new Error(`token --${nome} não encontrado`)
	return achado[1]
}

function luminancia(hex: string): number {
	const [r, g, b] = [1, 3, 5].map(i => {
		const canal = Number.parseInt(hex.slice(i, i + 2), 16) / 255
		return canal <= 0.03928 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4
	}) as [number, number, number]
	return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contraste(frente: string, fundo: string): number {
	const [clara, escura] = [luminancia(frente), luminancia(fundo)].sort((a, b) => b - a) as [number, number]
	return (clara + 0.05) / (escura + 0.05)
}

/** A cor do texto que uma regra do catálogo usa: `color: var(--x)`. */
function corDoTexto(seletor: string): string {
	const inicio = catalogo.indexOf(`${seletor} {`)
	if (inicio < 0) throw new Error(`regra ${seletor} não encontrada`)
	const regra = catalogo.slice(inicio, catalogo.indexOf('}', inicio))
	const achado = regra.match(/\n\tcolor: var\(--([a-z-]+)\);/)
	if (!achado?.[1]) throw new Error(`regra ${seletor} sem color`)
	return token(achado[1])
}

describe('hub · contraste do texto', () => {
	it('o texto apagado lê 4,5:1 sobre o branco e sobre o fundo da tela', () => {
		expect(contraste(token('text-muted'), token('surface'))).toBeGreaterThanOrEqual(4.5)
		expect(contraste(token('text-muted'), token('bg'))).toBeGreaterThanOrEqual(4.5)
	})

	it('o texto de cada selo lê 4,5:1 sobre o fundo do selo', () => {
		for (const [tom, fundo] of [
			['green', 'green-soft'],
			['warn', 'warn-soft'],
			['danger', 'danger-soft'],
			['info', 'info-soft'],
		] as const) {
			expect(contraste(corDoTexto(`.dwhub-selo[data-tom="${tom}"]`), token(fundo))).toBeGreaterThanOrEqual(
				4.5,
			)
		}
	})

	/** Task 56: o "Iniciar negociação" da B16 sai em verde cheio com texto branco, no hover e no foco. */
	it('o botão verde lê 4,5:1, e o fundo é token, não o gradiente', () => {
		const seletor = '.dwhub-botao[data-variante="verde"]'
		const inicio = catalogo.indexOf(`${seletor} {`)
		const regra = catalogo.slice(inicio, catalogo.indexOf('}', inicio))
		const fundo = regra.match(/\n\tbackground: var\(--([a-z-]+)\);/)?.[1]
		if (!fundo) throw new Error(`regra ${seletor} sem background`)
		expect(corDoTexto(seletor)).toBe(token('surface'))
		expect(contraste(corDoTexto(seletor), token(fundo))).toBeGreaterThanOrEqual(4.5)
	})
})

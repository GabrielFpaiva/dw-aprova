import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

/** Acha `<meta name="X" content="Y">` sem depender da ordem dos atributos. */
function meta(nome: string): string | undefined {
	for (const tag of html.match(/<meta\b[^>]*>/g) ?? []) {
		if (new RegExp(`\\bname="${nome}"`).test(tag)) return /\bcontent="([^"]*)"/.exec(tag)?.[1]
	}
	return undefined
}

describe('index.html: o app instalado no iPhone', () => {
	test('abre como app, sem a barra do Safari', () => {
		expect(meta('apple-mobile-web-app-capable')).toBe('yes')
	})

	test('a tela passa por baixo da barra de status (black-translucent)', () => {
		expect(meta('apple-mobile-web-app-status-bar-style')).toBe('black-translucent')
	})
})

import { describe, expect, it } from 'bun:test'
import { escaparHtml } from './escaparHtml'

describe('escaparHtml', () => {
	it('troca cada um dos cinco caracteres do HTML pela entidade', () => {
		expect(escaparHtml('&')).toBe('&amp;')
		expect(escaparHtml('<')).toBe('&lt;')
		expect(escaparHtml('>')).toBe('&gt;')
		expect(escaparHtml('"')).toBe('&quot;')
		expect(escaparHtml("'")).toBe('&#39;')
	})

	it('escapa o & antes das outras trocas, sem escapar duas vezes', () => {
		expect(escaparHtml(`<b>x</b>"'&`)).toBe('&lt;b&gt;x&lt;/b&gt;&quot;&#39;&amp;')
	})

	it('deixa o texto comum como está', () => {
		expect(escaparHtml('Olá, Ana: 123456')).toBe('Olá, Ana: 123456')
	})
})

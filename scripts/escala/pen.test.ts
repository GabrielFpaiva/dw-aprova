import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gravarVariaveis, type Pen, serializarPen, sobrasNoPen, tokenizarPen } from './pen'

const doc = (): Pen => ({
	version: '2.19',
	variables: { 'radius-card': { type: 'number', value: 16 } },
	children: [
		{
			type: 'frame',
			id: 'tela',
			gap: 20,
			padding: [6, 4, 0, 16],
			children: [
				{ type: 'text', id: 't1', fontSize: 14 },
				{ type: 'text', id: 't2', fontSize: 22 },
				{ type: 'frame', id: 'f', gap: 2, padding: 24, cornerRadius: 12, width: 16 },
				{ type: 'ref', id: 'r', ref: 'c', descendants: { x: { fontSize: 26, padding: [0, 18] } } },
			],
		},
	],
})

describe('escala · pen', () => {
	it('troca fontSize, gap e os itens de padding da tabela, inclusive nas overrides', () => {
		const d = doc()
		const trocas = tokenizarPen(d)
		// biome-ignore lint/suspicious/noExplicitAny: leitura de árvore em teste
		const [tela] = d.children as any[]
		expect(tela.gap).toBe('$espaco-10')
		expect(tela.padding).toEqual([6, 4, 0, '$espaco-8'])
		expect(tela.children[0].fontSize).toBe('$texto-3')
		expect(tela.children[1].fontSize).toBe(22)
		expect(tela.children[2]).toMatchObject({ gap: 2, padding: '$espaco-12', cornerRadius: 12, width: 16 })
		expect(tela.children[3].descendants.x).toEqual({ fontSize: '$texto-13', padding: [0, '$espaco-9'] })
		expect(trocas).toBe(6)
		expect(sobrasNoPen(d)).toBe(0)
	})

	it('rodar de novo não troca nada', () => {
		const d = doc()
		tokenizarPen(d)
		expect(tokenizarPen(d)).toBe(0)
	})

	it('conta o que sobrou antes de tokenizar', () => {
		expect(sobrasNoPen(doc())).toBe(6)
	})

	it('grava as 32 variáveis sem mexer nas que já existiam', () => {
		const d = doc()
		gravarVariaveis(d, 'antes')
		expect(d.variables?.['radius-card']).toEqual({ type: 'number', value: 16 })
		expect(d.variables?.['texto-3']).toEqual({ type: 'number', value: 14 })
		gravarVariaveis(d, 'depois')
		expect(d.variables?.['texto-3']).toEqual({ type: 'number', value: 16 })
		expect(d.variables?.['espaco-1']).toEqual({ type: 'number', value: 6 })
		expect(Object.keys(d.variables ?? {})).toHaveLength(33)
	})

	it('ler e gravar o dw-hub.pen sem mudar nada devolve o arquivo byte a byte', () => {
		const original = readFileSync('design/dw-hub.pen', 'utf8')
		expect(serializarPen(JSON.parse(original))).toBe(original)
	})
})

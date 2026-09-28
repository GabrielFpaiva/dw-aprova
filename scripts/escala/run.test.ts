import { describe, expect, it } from 'bun:test'
import { ARQUIVOS_CSS, type Arquivos, escalar, PEN, TOKENS_CSS, tokenizar } from './run'

function memoria(): Arquivos & { dados: Map<string, string> } {
	const dados = new Map<string, string>([
		[
			PEN,
			JSON.stringify(
				{ version: '2.19', variables: {}, children: [{ id: 'a', type: 'text', fontSize: 14 }] },
				null,
				2,
			),
		],
		[TOKENS_CSS, ':root {\n\t--navy: #12284c;\n}\n'],
		...ARQUIVOS_CSS.map(p => [p, '.a {\n\tgap: 12px;\n}\n'] as [string, string]),
	])
	return {
		dados,
		ler: p => dados.get(p) ?? '',
		gravar: (p, c) => {
			dados.set(p, c)
		},
	}
}

describe('escala · CLI', () => {
	it('tokenizar troca nos dois lados e grava os valores de hoje', () => {
		const fs = memoria()
		expect(tokenizar(fs)).toEqual({ trocasCss: ARQUIVOS_CSS.length, trocasPen: 1 })
		expect(fs.dados.get(ARQUIVOS_CSS[0] as string)).toContain('gap: var(--espaco-4);')
		expect(fs.dados.get(TOKENS_CSS)).toContain('--texto-3: 14px;')
		expect(JSON.parse(fs.dados.get(PEN) as string).variables['texto-3'].value).toBe(14)
	})

	it('escalar grava os valores novos nas variáveis, sem tocar nos CSS das telas', () => {
		const fs = memoria()
		tokenizar(fs)
		const tela = fs.dados.get(ARQUIVOS_CSS[0] as string)
		escalar(fs)
		expect(fs.dados.get(TOKENS_CSS)).toContain('--texto-3: 16px;')
		expect(JSON.parse(fs.dados.get(PEN) as string).variables['espaco-4'].value).toBe(9)
		expect(fs.dados.get(ARQUIVOS_CSS[0] as string)).toBe(tela)
	})

	it('escalar antes de tokenizar recusa e não grava nada', () => {
		const fs = memoria()
		const antes = new Map(fs.dados)
		expect(() => escalar(fs)).toThrow('rode `bun escala tokenizar` antes')
		expect(fs.dados).toEqual(antes)
	})

	it('tokenizar depois de escalar mantém a escala nova (não volta para os valores de antes)', () => {
		const fs = memoria()
		tokenizar(fs)
		escalar(fs)
		fs.gravar(ARQUIVOS_CSS[0] as string, '.a {\n\tgap: var(--espaco-4);\n\tpadding: 16px;\n}\n')
		tokenizar(fs)
		expect(fs.dados.get(TOKENS_CSS)).toContain('--texto-3: 16px;')
		expect(JSON.parse(fs.dados.get(PEN) as string).variables['espaco-4'].value).toBe(9)
		expect(fs.dados.get(ARQUIVOS_CSS[0] as string)).toContain('padding: var(--espaco-8);')
	})
})

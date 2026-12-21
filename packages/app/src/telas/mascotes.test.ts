import { describe, expect, it } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Task 119.3: as telas usam o conjunto de mascotes da DW. Este teste fixa a tabela de troca e a lista
// de arquivos de public/mascote, para o estilo antigo não voltar.
const TELAS = import.meta.dir
const PUBLIC = join(TELAS, '..', '..', 'public')
const SRC = join(TELAS, '..')

const TABELA: Record<string, string> = {
	'PreAprovacaoIntro.tsx': 'corretor-pasta',
	'TipoDeRenda.tsx': 'corretor-prancheta',
	'Analisando.tsx': 'corretor-notebook',
	'PreAprovacaoEmAnalise.tsx': 'corretor-notebook',
	'ResultadoPodeContinuar.tsx': 'corretor-celular',
	'DadosDeContato.tsx': 'corretor-celular',
	'PreAprovacaoAprovada.tsx': 'aperto-de-mao',
	'ResultadoPrecisaAvaliar.tsx': 'correspondente-papeis',
	'PreAprovacaoRecusada.tsx': 'correspondente-papeis',
	'Identidade.tsx': 'corretor-pasta',
	'IdentidadeConfirmada.tsx': 'corretor-celular',
	'DocumentoDevolvido.tsx': 'correspondente-papeis',
}

const ANTIGOS = [
	'analise',
	'renda',
	'pode-continuar',
	'precisa-avaliar',
	'identidade',
	'identidade-confirmada',
	'pre-aprovacao',
	'pre-aprovacao-aprovada',
	'documento-devolvido',
]

function fontes(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
		e.isDirectory()
			? fontes(join(dir, e.name))
			: /\.(tsx?|css|html)$/.test(e.name)
				? [join(dir, e.name)]
				: [],
	)
}

describe('mascotes das telas (task 119.3)', () => {
	it('public/mascote tem exatamente os 10 arquivos do conjunto', () => {
		expect(readdirSync(join(PUBLIC, 'mascote')).sort()).toEqual([
			'aperto-de-mao.png',
			'cliente-explorar.png',
			'cliente-perfil.png',
			'correspondente-papeis.png',
			'corretor-celular.png',
			'corretor-notebook.png',
			'corretor-pasta.png',
			'corretor-prancheta.png',
			'duda-acenando.png',
			// a foto da Duda ao lado das falas dela no chat (C-9)
			'duda-rosto.png',
		])
	})

	it('o assistente-dw.png antigo não existe mais', () => {
		expect(existsSync(join(PUBLIC, 'assistente-dw.png'))).toBe(false)
	})

	for (const [arquivo, mascote] of Object.entries(TABELA)) {
		it(`${arquivo} usa /mascote/${mascote}.png`, () => {
			const fonte = readFileSync(join(TELAS, arquivo), 'utf8')
			expect(fonte).toContain(`/mascote/${mascote}.png`)
			expect([...fonte.matchAll(/\/mascote\/([\w-]+)\.png/g)].map(m => m[1])).toEqual(
				Array(fonte.match(/\/mascote\//g)?.length).fill(mascote),
			)
		})
	}

	it('nenhum arquivo do src referencia os 10 mascotes antigos', () => {
		const proibidos = [...ANTIGOS.map(n => `/mascote/${n}.png`), 'assistente-dw']
		for (const f of fontes(SRC)) {
			if (f.endsWith('mascotes.test.ts')) continue
			const texto = readFileSync(f, 'utf8')
			for (const p of proibidos) expect(`${f}: ${texto.includes(p) ? p : ''}`).toBe(`${f}: `)
		}
	})

	it('a 05B mostra o mascote inteiro, sem a caixa cortada', () => {
		const fonte = readFileSync(join(TELAS, 'TipoDeRenda.tsx'), 'utf8')
		expect(fonte).not.toContain('overflow-hidden')
		expect(fonte).not.toContain('h-21')
		expect(fonte).toContain('object-contain')
	})
})

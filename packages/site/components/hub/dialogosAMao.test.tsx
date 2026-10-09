import { describe, expect, it, mock } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ComponentProps, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { CancelarNegociacao } = await import('./DialogosDaNegociacao')
const { Visita } = await import('./corretor/Visita')
const { Liberacao } = await import('./corretor/Leads')
const { UnidadeTomada } = await import('./corretor/UnidadeTomada')
const { DesativarCorretor } = await import('./gerente/DesativarCorretor')
const { Documento } = await import('./correspondente/Documento')
const { BaixarDocumento } = await import('./correspondente/Documento.stories')

/**
 * Task 46: os seis diálogos feitos à mão (que não usam o `Dialogo`) usavam o id fixo
 * `dwhub-dialogo-titulo`, sem `aria-describedby`: dois na árvore (um saindo pela animação, outro
 * entrando) repetiam o id, e o `aria-labelledby` pegava o primeiro. O foco, o Tab e o Esc são do
 * `useFocoDoDialogo`, provados no navegador (`e2e/desativar-da-equipe.spec.ts`).
 */
const DIALOGOS: [string, ReactElement, string, string][] = [
	[
		'cancelar negociação (B08)',
		<CancelarNegociacao key="c" subtitulo="Ana Paula · Reserva do Vale" motivo="" />,
		'Cancelar negociação',
		'Ana Paula · Reserva do Vale',
	],
	[
		'visita (B06)',
		<Visita
			key="v"
			modo="AGENDAR"
			titulo="Letícia Prado · Vista Norte"
			detalhe="Vista Norte · T1 · 1104"
			data="05/09/2026"
			hora="15:00"
			texto=""
		/>,
		'Letícia Prado · Vista Norte',
		'Vista Norte · T1 · 1104',
	],
	[
		'liberar continuação (B03)',
		<Liberacao key="l" lead="Ana Paula Moreira" explicacao="Bloqueado" motivo="" registro="Registro" />,
		'Liberar continuação',
		'Ana Paula Moreira',
	],
	[
		'unidade tomada (B12)',
		<UnidadeTomada
			key="u"
			unidade="Reserva do Vale · T2 · 411"
			explicacao="Outro"
			quemFicou={null}
			alternativas={[]}
		/>,
		'Essa unidade acabou de ser bloqueada',
		'Reserva do Vale · T2 · 411',
	],
	[
		'desativar corretor (D03.1)',
		<DesativarCorretor
			key="d"
			nome="Caio Rocha"
			subtitulo="Corretor · 3 clientes"
			destinos={[]}
			destinoId=""
		/>,
		'Desativar Caio Rocha',
		'Corretor · 3 clientes',
	],
	[
		'baixar documento (C07)',
		<Documento key="b" {...(BaixarDocumento.args as ComponentProps<typeof Documento>)} />,
		'Baixar documento',
		(BaixarDocumento.args as ComponentProps<typeof Documento>).download?.arquivo ?? '',
	],
]

/** O texto que um atributo do diálogo aponta, pelo `id`. */
function apontado(html: string, atributo: string) {
	const id = html.match(new RegExp(`role="(?:alert)?dialog"[^>]*${atributo}="([^"]+)"`))?.[1]
	return id ? html.match(new RegExp(`id="${id}"[^>]*>(.*?)</`))?.[1]?.replace(/<!-- -->/g, '') : undefined
}

describe('hub · os diálogos feitos à mão (task 46)', () => {
	for (const [nome, elemento, titulo, subtitulo] of DIALOGOS) {
		it(`${nome}: nomeado pelo título, descrito pelo subtítulo, e o cartão recebe o foco`, () => {
			const html = renderToStaticMarkup(elemento)
			expect(apontado(html, 'aria-labelledby')).toBe(titulo)
			expect(apontado(html, 'aria-describedby')).toBe(subtitulo)
			expect(html).toMatch(/role="(?:alert)?dialog"[^>]*tabindex="-1"/)
		})

		it(`${nome}: dois na mesma página não repetem o id do título`, () => {
			const html = renderToStaticMarkup(
				<>
					{elemento}
					{elemento}
				</>,
			)
			const ids = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map(m => m[1])
			expect(new Set(ids).size).toBe(ids.length)
		})
	}

	it('o id fixo do título não volta ao código', () => {
		const arquivos = (pasta: string): string[] =>
			readdirSync(pasta).flatMap(nome => {
				const caminho = join(pasta, nome)
				return statSync(caminho).isDirectory() ? arquivos(caminho) : /\.tsx?$/.test(nome) ? [caminho] : []
			})
		const raiz = join(import.meta.dir, '..', '..')
		const comIdFixo = ['components', 'app', 'lib']
			.flatMap(pasta => arquivos(join(raiz, pasta)))
			.filter(arquivo => !arquivo.endsWith('dialogosAMao.test.tsx'))
			.filter(arquivo => /id="dwhub-(dialogo|visualizador)-titulo"/.test(readFileSync(arquivo, 'utf8')))
		expect(comIdFixo).toEqual([])
	})
})

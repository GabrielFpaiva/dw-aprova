import { describe, expect, it } from 'bun:test'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/**
 * Todo destino `/dwhub…` escrito no código tem que existir na árvore de `app/`. Foi o que faltou para
 * pegar "Ver unidades" e "Gerenciar" (`/dwhub/imoveis/unidades`), "Como funciona"
 * (`/dwhub/ajuda/leads`) e o `#convidar` da equipe, que apontavam para lugar nenhum.
 *
 * Lê o texto dos arquivos, não o grafo do React: pega string e template literal em qualquer lugar
 * (`href`, `location.href`, `router.replace`). Um `${…}` vale por um segmento dinâmico (`[id]`).
 *
 * E só ele: um literal no lugar de `[id]` não casa. O Next renderizaria `/dwhub/imoveis/unidades`
 * pela `[empreendimentoId]`, e a API recusaria `unidades`, que não é UUID — era um dos links quebrados.
 */

const RAIZ = join(import.meta.dir, '..', '..')
const PASTAS = ['app', 'components', 'lib']

function arquivos(pasta: string): string[] {
	return readdirSync(pasta).flatMap(nome => {
		const caminho = join(pasta, nome)
		if (statSync(caminho).isDirectory()) return arquivos(caminho)
		return /\.tsx?$/.test(nome) && !/\.(test|stories)\.tsx?$/.test(nome) ? [caminho] : []
	})
}

/** As rotas de `app/dwhub`, como segmentos: grupos `(x)` somem, `[x]` casa qualquer segmento. */
function rotas(): string[][] {
	return arquivos(join(RAIZ, 'app', 'dwhub'))
		.filter(caminho => caminho.endsWith(`${sep}page.tsx`))
		.map(caminho =>
			[
				'dwhub',
				...relative(join(RAIZ, 'app', 'dwhub'), caminho)
					.split(sep)
					.slice(0, -1),
			].filter(segmento => !/^\(.*\)$/.test(segmento)),
		)
}

function existe(destino: string, arvore: string[][]): boolean {
	const segmentos = destino
		.replace(/[?#].*$/, '')
		.split('/')
		.filter(Boolean)
	return arvore.some(
		rota =>
			rota.length === segmentos.length &&
			rota.every((parte, i) =>
				/^\[.*\]$/.test(parte) ? segmentos[i] === ':dinamico' : parte === segmentos[i],
			),
	)
}

/** Os destinos literais de um arquivo, com `${…}` trocado por um segmento dinâmico. */
function destinos(texto: string): string[] {
	return [...texto.matchAll(/['"`](\/dwhub(?:\/[^'"`\s]*)?)['"`]/g)].map(([, destino]) =>
		(destino as string).replace(/\$\{[^}]*\}|\{[^}]*\}|\[[^\]]*\]/g, ':dinamico'),
	)
}

describe('hub · rotas', () => {
	const arvore = rotas()
	const codigo = PASTAS.flatMap(pasta => arquivos(join(RAIZ, pasta)))

	it('a árvore de app/dwhub foi lida', () => {
		expect(existe('/dwhub/clientes/:dinamico', arvore)).toBe(true)
		expect(existe('/dwhub/imoveis/novo', arvore)).toBe(true)
		expect(existe('/dwhub/imoveis/unidades/x', arvore)).toBe(false)
	})

	/** Os três destinos quebrados que a task 04 tirou: o teste tem que reprovar cada um. */
	it('reprova os links quebrados da task 04', () => {
		expect(existe('/dwhub/imoveis/unidades', arvore)).toBe(false)
		expect(existe('/dwhub/ajuda/leads', arvore)).toBe(false)
		expect(existe('/dwhub/:dinamico', arvore)).toBe(false)
	})

	/**
	 * Task 106.9: o aviso da conta desativada existe e fica fora de `(protegido)`. Dentro, o guard leria o
	 * perfil, receberia o 403 e mandaria ao próprio aviso de novo.
	 */
	it('o aviso da conta desativada existe, fora de (protegido)', () => {
		expect(existe('/dwhub/conta-desativada', arvore)).toBe(true)
		const pagina = arquivos(join(RAIZ, 'app', 'dwhub')).filter(caminho =>
			caminho.endsWith(`${sep}conta-desativada${sep}page.tsx`),
		)
		expect(pagina.map(caminho => relative(join(RAIZ, 'app'), caminho).split(sep))).toEqual([
			['dwhub', 'conta-desativada', 'page.tsx'],
		])
	})

	it('nenhum destino /dwhub aponta para rota que não existe', () => {
		const quebrados = codigo.flatMap(caminho =>
			destinos(readFileSync(caminho, 'utf8'))
				// um arquivo de `public/` (o manifest do Hub) também é destino que existe
				.filter(destino => !existe(destino, arvore) && !existsSync(join(RAIZ, 'public', destino)))
				.map(destino => `${relative(RAIZ, caminho)}: ${destino}`),
		)
		expect(quebrados).toEqual([])
	})

	/** Âncora solta na página (`#convidar`) é link para lugar nenhum: nenhuma tela do Hub tem id de destino. */
	it('nenhum href do Hub é uma âncora', () => {
		const ancoras = codigo
			.filter(caminho => caminho.includes(`${sep}hub${sep}`) || caminho.includes(`${sep}dwhub${sep}`))
			.flatMap(caminho =>
				[...readFileSync(caminho, 'utf8').matchAll(/href(?:=|:\s*)['"`{]*(#[^'"`\s}]*)/g)].map(
					([, ancora]) => `${relative(RAIZ, caminho)}: ${ancora}`,
				),
			)
		expect(ancoras).toEqual([])
	})
})

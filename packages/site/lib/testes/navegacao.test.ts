import { describe, expect, it } from 'bun:test'
import path from 'node:path'
import { moduloDaNavegacao } from './navegacao'

/** A raiz do site, por `import.meta.dir`: o teste roda de dentro de `packages/site` ou da raiz do monorepo. */
const RAIZ_DO_SITE = path.join(import.meta.dir, '../..')

describe('mockarNavegacao · o mock de next/navigation', () => {
	/**
	 * `mock.module` troca o módulo inteiro e vale para o processo todo: um mock que exporta só
	 * `usePathname` derruba, conforme a ordem dos arquivos, quem importa `useSearchParams` ou `notFound`
	 * ("Export named X not found"). O helper registra o módulo real, sobrescrito só no que o teste pede.
	 */
	it('exporta toda chave do next/navigation real', async () => {
		const real = await import('next/navigation')
		const mock = moduloDaNavegacao()
		const faltando = Object.keys(real).filter(chave => !(chave in mock))
		expect(faltando).toEqual([])
	})

	it('sobrescreve só usePathname, useRouter e useSearchParams, com os padrões do Hub', () => {
		const mock = moduloDaNavegacao()
		expect(mock.usePathname()).toBe('/dwhub')
		expect(mock.useRouter()).toEqual({})
		expect(mock.useSearchParams().toString()).toBe('')
	})

	it('aceita o caminho, o router e a consulta que o teste pede', () => {
		let consulta = 'a=1'
		const push = () => {}
		const mock = moduloDaNavegacao({
			pathname: '/dwhub/clientes',
			router: { push },
			searchParams: () => new URLSearchParams(consulta),
		})
		expect(mock.usePathname()).toBe('/dwhub/clientes')
		expect(mock.useRouter()).toEqual({ push })
		expect(mock.useSearchParams().get('a')).toBe('1')
		consulta = 'a=2'
		expect(mock.useSearchParams().get('a')).toBe('2')
	})
})

describe('mockarNavegacao · ninguém mocka next/navigation por fora', () => {
	it('nenhum teste chama mock.module de next/navigation fora do helper', async () => {
		const REGRA = /mock\.module\(\s*['"`]next\/navigation/
		const permitidos = new Set(['lib/testes/navegacao.ts', 'lib/testes/navegacao.test.ts'])
		const infratores: string[] = []
		for (const pasta of ['app', 'lib', 'components']) {
			const raiz = path.join(RAIZ_DO_SITE, pasta)
			for (const glob of ['**/*.test.ts', '**/*.test.tsx']) {
				for await (const arquivo of new Bun.Glob(glob).scan({ cwd: raiz })) {
					const relativo = `${pasta}/${arquivo.replaceAll('\\', '/')}`
					if (permitidos.has(relativo)) continue
					if (REGRA.test(await Bun.file(path.join(raiz, arquivo)).text())) infratores.push(relativo)
				}
			}
		}
		expect(infratores.sort()).toEqual([])
		// Prazo explícito: lê ~200 arquivos do disco e, no cold start, passou dos 5 s padrão.
	}, 30_000)
})

import { describe, expect, it } from 'bun:test'
import path from 'node:path'
import { PENDENCIAS } from './pendencias'

/**
 * A raiz do site, por `import.meta.dir` — nunca `.scan('.')`: este arquivo roda tanto de dentro de
 * `packages/site` quanto da raiz do monorepo (`bun test packages/site/lib/hub/...` a partir dela),
 * e um `cwd` implícito faria o glob não achar nada num dos dois lugares.
 */
const RAIZ_DO_SITE = path.join(import.meta.dir, '../..')

/** Os caminhos (absolutos) de todo `.tsx` de produto do Hub — sem stories nem testes. */
async function arquivosDoHub(): Promise<string[]> {
	const arquivos: string[] = []
	for (const raiz of ['components/hub', 'app/dwhub']) {
		const raizAbsoluta = path.join(RAIZ_DO_SITE, raiz)
		for await (const arquivo of new Bun.Glob('**/*.tsx').scan({ cwd: raizAbsoluta })) {
			if (arquivo.includes('.stories.') || arquivo.includes('.test.')) continue
			arquivos.push(path.join(raizAbsoluta, arquivo))
		}
	}
	return arquivos
}

/** Varre os fontes do Hub atrás de cada forma de usar uma pendência. */
async function idsUsados(arquivos: string[]): Promise<Set<string>> {
	const padroes = [
		/pendente\('([a-z0-9-]+)'\)/g,
		/rotaDaPendencia\('([a-z0-9-]+)'\)/g,
		/AvisoEmConstrucao id="([a-z0-9-]+)"/g,
		/pendencia="([a-z0-9-]+)"/g,
	]
	const usados = new Set<string>()
	for (const arquivo of arquivos) {
		const texto = await Bun.file(arquivo).text()
		for (const re of padroes) for (const m of texto.matchAll(re)) usados.add(m[1] as string)
	}
	return usados
}

/**
 * Um `<Seletor` sem ação compila, renderiza e não faz nada — é o mesmo clique morto que esta entrega
 * inteira existe para evitar. Este teste é a trava contra o próximo. A ação é `aoClicar` (o gatilho
 * sem lista) ou `aoEscolher` (com a lista de opções: a B10 e os filtros das listas, task 20).
 */
/** Cada uso de `<Componente ... />`, até o `/>` que o fecha — Seletor e Busca são sempre auto-fechados. */
function usosDe(componente: 'Seletor' | 'Busca', texto: string): string[] {
	return [...texto.matchAll(new RegExp(`<${componente}\\b[\\s\\S]*?\\/>`, 'g'))].map(m => m[0])
}

describe('hub · a lista de pendências não mente', () => {
	it('todo item da lista é usado por algum controle', async () => {
		const usados = await idsUsados(await arquivosDoHub())
		expect(Object.keys(PENDENCIAS).filter(id => !usados.has(id))).toEqual([])
	})
	it('todo id usado existe na lista', async () => {
		const usados = await idsUsados(await arquivosDoHub())
		expect([...usados].filter(id => !(id in PENDENCIAS))).toEqual([])
	})
})

describe('hub · nenhum Seletor mudo', () => {
	it('todo <Seletor> de produto tem aoClicar ou, com opções, aoEscolher', async () => {
		const mudos: string[] = []
		for (const arquivo of await arquivosDoHub()) {
			const texto = await Bun.file(arquivo).text()
			for (const uso of usosDe('Seletor', texto)) {
				const age = uso.includes('aoClicar') || (uso.includes('opcoes') && uso.includes('aoEscolher'))
				if (!age) mudos.push(`${arquivo}: ${uso}`)
			}
		}
		expect(mudos).toEqual([])
	})
})

/**
 * Uma `<Busca>` sem `aoMudar` era um campo que só levava ao "ainda não implementado". Desde 29/09
 * (A6) a busca que não filtra sai da tela: a que fica, filtra.
 */
describe('hub · nenhuma Busca que não filtra', () => {
	it('toda <Busca> de produto tem aoMudar', async () => {
		const mudas: string[] = []
		for (const arquivo of await arquivosDoHub()) {
			const texto = await Bun.file(arquivo).text()
			for (const uso of usosDe('Busca', texto)) if (!uso.includes('aoMudar')) mudas.push(`${arquivo}: ${uso}`)
		}
		expect(mudas).toEqual([])
	})
})

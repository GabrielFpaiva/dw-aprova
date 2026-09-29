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
 * Um `<Seletor` sem `aoClicar` compila, renderiza e não faz nada — é o mesmo clique morto que
 * esta entrega inteira existe para evitar. Este teste é a trava contra o próximo.
 *
 * `components/hub/corretor/Imoveis.tsx` está fora: a B10 e o seletor dela são da outra task (ver
 * "Fica com outra task" no spec) — o dono do ponto é quem decide o destino, não este teste.
 */
const SEM_AOCLICAR_PERMITIDO = new Set([path.join(RAIZ_DO_SITE, 'components/hub/corretor/Imoveis.tsx')])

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
	it('todo <Seletor> de produto tem aoClicar, fora da B10 (outra task)', async () => {
		const mudos: string[] = []
		for (const arquivo of await arquivosDoHub()) {
			if (SEM_AOCLICAR_PERMITIDO.has(arquivo)) continue
			const texto = await Bun.file(arquivo).text()
			for (const uso of usosDe('Seletor', texto))
				if (!uso.includes('aoClicar')) mudos.push(`${arquivo}: ${uso}`)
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

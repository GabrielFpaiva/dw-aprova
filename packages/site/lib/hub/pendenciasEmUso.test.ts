import { describe, expect, it } from 'bun:test'
import { PENDENCIAS } from './pendencias'

/** Varre os fontes do Hub atrás de cada forma de usar uma pendência. */
async function idsUsados(): Promise<Set<string>> {
	const padroes = [
		/pendente\('([a-z0-9-]+)'\)/g,
		/rotaDaPendencia\('([a-z0-9-]+)'\)/g,
		/AvisoEmConstrucao id="([a-z0-9-]+)"/g,
		/pendencia="([a-z0-9-]+)"/g,
	]
	const usados = new Set<string>(['busca-nas-listas']) // padrão da Busca (acaoDaBusca.ts)
	for (const raiz of ['components/hub', 'app/dwhub']) {
		for await (const arquivo of new Bun.Glob(`${raiz}/**/*.tsx`).scan('.')) {
			if (arquivo.includes('.stories.') || arquivo.includes('.test.')) continue
			const texto = await Bun.file(arquivo).text()
			for (const re of padroes) for (const m of texto.matchAll(re)) usados.add(m[1] as string)
		}
	}
	return usados
}

describe('hub · a lista de pendências não mente', () => {
	it('todo item da lista é usado por algum controle', async () => {
		const usados = await idsUsados()
		expect(Object.keys(PENDENCIAS).filter(id => !usados.has(id))).toEqual([])
	})
	it('todo id usado existe na lista', async () => {
		const usados = await idsUsados()
		expect([...usados].filter(id => !(id in PENDENCIAS))).toEqual([])
	})
})

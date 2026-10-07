import { beforeEach, describe, expect, it } from 'bun:test'
import { aquecerCapas, CAPA_DA_ROTA, capasParaAquecer, esquecerCapasAquecidas } from './capas'
import { COMO_FUNCIONA, NAVEGACAO } from './conteudo'
import { MIDIA_COLABORADORES } from './corretores'
import { MIDIA_DUVIDAS } from './duvidas'
import { HOME } from './home'

describe('capas · a foto de cada rota da barra', () => {
	it('toda rota da barra tem a foto que a abre', () => {
		for (const { href } of NAVEGACAO) expect(CAPA_DA_ROTA[href]).toBeString()
		expect(CAPA_DA_ROTA).toEqual({
			'/': HOME.hero.foto,
			'/como-funciona': COMO_FUNCIONA.midia.abertura,
			'/colaboradores': MIDIA_COLABORADORES,
			'/duvidas': MIDIA_DUVIDAS,
		})
	})

	it('aquece as das outras rotas, não a da página em que a pessoa está', () => {
		expect(capasParaAquecer('/colaboradores')).toEqual([
			HOME.hero.foto,
			COMO_FUNCIONA.midia.abertura,
			MIDIA_DUVIDAS,
		])
		expect(capasParaAquecer('/dwhub')).toHaveLength(NAVEGACAO.length)
	})
})

describe('capas · aquecer', () => {
	let pedidas: string[]
	const ambiente = (saveData = false) => ({
		ocioso: (fn: () => void) => fn(),
		carregar: (url: string) => {
			pedidas.push(url)
		},
		economizarDados: saveData,
	})

	beforeEach(() => {
		pedidas = []
		esquecerCapasAquecidas()
	})

	it('pede cada foto das outras rotas uma vez, mesmo trocando de página várias vezes', () => {
		aquecerCapas('/', ambiente())
		aquecerCapas('/duvidas', ambiente())
		expect(pedidas.sort()).toEqual([...Object.values(CAPA_DA_ROTA)].sort())
	})

	it('com economia de dados ligada, não baixa nada adiantado', () => {
		aquecerCapas('/', ambiente(true))
		expect(pedidas).toEqual([])
	})
})

import { describe, expect, it } from 'bun:test'
import { IMOVEIS } from './conteudo'
import { destaquesDaVitrine } from './destaquesDaVitrine'

describe('destaques da landing', () => {
	it('mostra só três e prioriza Cidade Jardim, Porto Resort e Vila Real sem alterar o catálogo', () => {
		const ids = [
			'e24c50f1-9750-444e-8936-0970657f7fbd',
			'62f46ec9-361e-49cd-9c0e-a5674a8303d9',
			'39f6191f-4751-4af6-8755-032b2681b098',
		]
		const catalogo = [...IMOVEIS, ...ids.toReversed().map(id => ({ ...IMOVEIS[0], id }))]
		expect(destaquesDaVitrine(catalogo).map(i => i.id)).toEqual(ids)
		expect(catalogo).toHaveLength(IMOVEIS.length + 3)
	})
	it('completa com os disponíveis se um destaque estiver oculto, e aceita catálogo menor ou vazio', () => {
		expect(destaquesDaVitrine(IMOVEIS)).toEqual(IMOVEIS.slice(0, 3))
		expect(destaquesDaVitrine(IMOVEIS.slice(0, 1))).toHaveLength(1)
		expect(destaquesDaVitrine([])).toEqual([])
	})
})

import { describe, expect, it } from 'bun:test'
import { acaoDaBusca } from './acaoDaBusca'

describe('hub · busca sem filtro leva à pendência', () => {
	it('busca que filtra (aoMudar) nunca vira pendência', () =>
		expect(acaoDaBusca({ aoMudar: () => {}, pendencia: 'busca-nas-listas' })).toEqual({ tipo: 'filtra' }))
	it('busca sem aoMudar leva à pendência dada', () =>
		expect(acaoDaBusca({ pendencia: 'busca-global' })).toEqual({ tipo: 'pendente', id: 'busca-global' }))
	it('sem pendência dada, é a das listas', () =>
		expect(acaoDaBusca({})).toEqual({ tipo: 'pendente', id: 'busca-nas-listas' }))
})

import { describe, expect, it } from 'bun:test'
import { acaoDaBusca, teclaAtivaBusca } from './acaoDaBusca'

describe('hub · busca sem filtro leva à pendência', () => {
	it('busca que filtra (aoMudar) nunca vira pendência', () =>
		expect(acaoDaBusca({ aoMudar: () => {}, pendencia: 'busca-nas-listas' })).toEqual({ tipo: 'filtra' }))
	it('busca sem aoMudar leva à pendência dada', () =>
		expect(acaoDaBusca({ pendencia: 'busca-nas-listas' })).toEqual({
			tipo: 'pendente',
			id: 'busca-nas-listas',
		}))
	it('sem pendência dada, é a das listas', () =>
		expect(acaoDaBusca({})).toEqual({ tipo: 'pendente', id: 'busca-nas-listas' }))
})

describe('hub · tecla que ativa a busca pendente', () => {
	const tecla = (
		key: string,
		mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {},
	) => ({
		key,
		ctrlKey: false,
		metaKey: false,
		altKey: false,
		...mods,
	})
	it('Enter ativa', () => expect(teclaAtivaBusca(tecla('Enter'))).toBe(true))
	it('uma letra ativa', () => expect(teclaAtivaBusca(tecla('a'))).toBe(true))
	it('Tab não ativa: é navegação de foco', () => expect(teclaAtivaBusca(tecla('Tab'))).toBe(false))
	it('Shift sozinho não ativa', () => expect(teclaAtivaBusca(tecla('Shift'))).toBe(false))
	it('letra com Cmd/Ctrl é atalho, não ativa', () =>
		expect(teclaAtivaBusca(tecla('l', { metaKey: true }))).toBe(false))
})

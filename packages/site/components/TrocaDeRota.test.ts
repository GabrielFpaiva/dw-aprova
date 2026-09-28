import { describe, expect, it } from 'bun:test'
import { chaveDaRota } from './TrocaDeRota'

describe('TrocaDeRota · chaveDaRota', () => {
	it('o site remonta a cada rota', () => {
		expect(chaveDaRota('/')).toBe('/')
		expect(chaveDaRota('/como-funciona')).toBe('/como-funciona')
	})
	it('o Hub divide uma chave só, e não remonta ao navegar', () => {
		expect(chaveDaRota('/dwhub')).toBe('/dwhub')
		expect(chaveDaRota('/dwhub/clientes')).toBe('/dwhub')
		expect(chaveDaRota('/dwhub/clientes/123/documentos')).toBe('/dwhub')
	})
	it('só o prefixo exato é Hub', () => {
		expect(chaveDaRota('/dwhubs')).toBe('/dwhubs')
	})
})

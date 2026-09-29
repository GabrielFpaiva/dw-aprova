import { beforeEach, describe, expect, it } from 'bun:test'
import { anotarTroca, anotarVoltaDoNavegador, sentidoEntre, tomarEntrada } from './transicao'

describe('transicao · sentidoEntre', () => {
	it('ir a um item mais adiante na barra avança; a um anterior, volta', () => {
		expect(sentidoEntre('/', '/duvidas')).toBe('avanca')
		expect(sentidoEntre('/duvidas', '/')).toBe('volta')
	})

	it('sem eixo para rota fora da barra ou para a rota atual', () => {
		expect(sentidoEntre('/dwhub', '/')).toBeNull()
		expect(sentidoEntre('/', '/')).toBeNull()
	})
})

describe('transicao · a entrada da rota nova', () => {
	beforeEach(() => {
		tomarEntrada()
	})

	it('a primeira carga da página não anima', () => {
		expect(tomarEntrada()).toBeNull()
	})

	it('o clique na barra deixa o sentido para a rota que vai montar', () => {
		anotarTroca('/', '/como-funciona')
		expect(tomarEntrada()).toBe('avanca')
	})

	it('a entrada é tomada uma vez só: a rota seguinte não herda o sentido', () => {
		anotarTroca('/duvidas', '/colaboradores')
		expect(tomarEntrada()).toBe('volta')
		expect(tomarEntrada()).toBeNull()
	})

	it('clicar na rota em que já se está não deixa nada pendente', () => {
		anotarTroca('/duvidas', '/duvidas')
		expect(tomarEntrada()).toBeNull()
	})

	it('voltar e avançar do navegador não têm eixo: a página só esmaece', () => {
		anotarVoltaDoNavegador()
		expect(tomarEntrada()).toBe('esmaece')
	})

	it('link para fora da barra esmaece em vez de deslizar para um lado arbitrário', () => {
		anotarTroca('/', '/dwhub/login')
		expect(tomarEntrada()).toBe('esmaece')
	})
})

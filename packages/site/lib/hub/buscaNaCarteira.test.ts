import { describe, expect, it } from 'bun:test'
import { caminhoDaCarteira, casaComABusca } from './buscaNaCarteira'

/** Anexo B, item 33: a busca da B04 era local, sobre 50 linhas, e comparava o CPF mascarado. */
describe('hub · B04 a busca vai à API', () => {
	it('sem busca e sem aba, a carteira inteira', () => {
		expect(caminhoDaCarteira('TODOS', '')).toBe('/hub/corretor/clientes')
		expect(caminhoDaCarteira('TODOS', '   ')).toBe('/hub/corretor/clientes')
	})

	it('a aba e a busca viram parâmetros', () => {
		expect(caminhoDaCarteira('NEGOCIACAO', '')).toBe('/hub/corretor/clientes?aba=NEGOCIACAO')
		expect(caminhoDaCarteira('TODOS', ' Thiago ')).toBe('/hub/corretor/clientes?busca=Thiago')
		expect(caminhoDaCarteira('NEGOCIACAO', '529.982')).toBe(
			'/hub/corretor/clientes?aba=NEGOCIACAO&busca=529.982',
		)
	})

	it('a etapa do seletor (task 20) também vai à API', () => {
		expect(caminhoDaCarteira('EM_NEGOCIACAO', '', 'FINANCIAMENTO')).toBe(
			'/hub/corretor/clientes?aba=EM_NEGOCIACAO&etapa=FINANCIAMENTO',
		)
		expect(caminhoDaCarteira('TODOS', 'Ana', null)).toBe('/hub/corretor/clientes?busca=Ana')
	})
})

describe('hub · B02 a busca local compara dígitos com dígitos', () => {
	it('pelo nome, sem diferença de maiúsculas', () => {
		expect(casaComABusca('Thiago Souza', '•••.982.•••-••', 'thiago')).toBe(true)
		expect(casaComABusca('Thiago Souza', '•••.982.•••-••', 'ana')).toBe(false)
	})

	it('pelos dígitos que o CPF mascarado mostra, com ou sem pontuação', () => {
		expect(casaComABusca('Thiago Souza', '•••.982.•••-••', '982')).toBe(true)
		expect(casaComABusca('Thiago Souza', '•••.982.•••-••', '.982.')).toBe(true)
		expect(casaComABusca('Thiago Souza', '•••.982.•••-••', '123')).toBe(false)
	})

	it('busca vazia casa com tudo', () => {
		expect(casaComABusca('Thiago Souza', '•••.982.•••-••', '  ')).toBe(true)
	})
})

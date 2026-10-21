import { describe, expect, it } from 'bun:test'
import { indiceAoAbrir, teclaNoMenu } from './teclasDoSeletor'

/**
 * Task 46 (parcial, com a 20): o Seletor abria a lista e não fechava com Esc nem devolvia o foco ao
 * gatilho; quem usa teclado ficava preso no menu (anexo B, N2: "Seletor sem teclado").
 */
describe('hub · teclado no menu do Seletor', () => {
	it('Esc fecha e devolve o foco ao gatilho', () => {
		expect(teclaNoMenu('Escape', 0, 3)).toEqual({ tipo: 'fechar', devolverFoco: true })
	})

	it('Tab fecha e deixa o foco seguir o caminho dele', () => {
		expect(teclaNoMenu('Tab', 1, 3)).toEqual({ tipo: 'fechar', devolverFoco: false })
	})

	it('as setas andam pela lista, dando a volta nas pontas', () => {
		expect(teclaNoMenu('ArrowDown', 0, 3)).toEqual({ tipo: 'focar', indice: 1 })
		expect(teclaNoMenu('ArrowDown', 2, 3)).toEqual({ tipo: 'focar', indice: 0 })
		expect(teclaNoMenu('ArrowUp', 0, 3)).toEqual({ tipo: 'focar', indice: 2 })
	})

	it('Home e End vão às pontas', () => {
		expect(teclaNoMenu('Home', 2, 3)).toEqual({ tipo: 'focar', indice: 0 })
		expect(teclaNoMenu('End', 0, 3)).toEqual({ tipo: 'focar', indice: 2 })
	})

	it('outra tecla não é do menu (Enter e espaço são do botão da opção)', () => {
		expect(teclaNoMenu('Enter', 0, 3)).toEqual({ tipo: 'nada' })
		expect(teclaNoMenu('a', 0, 3)).toEqual({ tipo: 'nada' })
	})

	it('ao abrir, o foco vai à opção escolhida; sem ela, à primeira', () => {
		const opcoes = [{ rotulo: 'Todos' }, { rotulo: 'Reserva do Vale' }]
		expect(indiceAoAbrir(opcoes, 'Reserva do Vale')).toBe(1)
		expect(indiceAoAbrir(opcoes, 'Outro')).toBe(0)
	})

	/** Filtros da G02 (20/10): o rótulo da opção leva o número, e o do gatilho não; vale a id. */
	it('ao abrir, a id escolhida ganha do rótulo', () => {
		const opcoes = [
			{ id: '', rotulo: 'Todos os assuntos' },
			{ id: 'documentos', rotulo: 'Documentos · 3' },
		]
		expect(indiceAoAbrir(opcoes, 'Documentos', 'documentos')).toBe(1)
		expect(indiceAoAbrir(opcoes, 'Documentos')).toBe(0)
	})
})

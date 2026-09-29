import { describe, expect, it } from 'bun:test'
import { comecarAtividade, haAtividade } from './atividade'

describe('hub · atividade (a barra do topo)', () => {
	it('acende com uma atividade e apaga quando todas terminam', () => {
		expect(haAtividade()).toBe(false)
		const fimA = comecarAtividade()
		const fimB = comecarAtividade()
		expect(haAtividade()).toBe(true)
		fimA()
		expect(haAtividade()).toBe(true)
		fimB()
		expect(haAtividade()).toBe(false)
	})

	it('terminar duas vezes a mesma atividade não apaga a de outro', () => {
		const fimA = comecarAtividade()
		const fimB = comecarAtividade()
		fimA()
		fimA()
		expect(haAtividade()).toBe(true)
		fimB()
		expect(haAtividade()).toBe(false)
	})
})

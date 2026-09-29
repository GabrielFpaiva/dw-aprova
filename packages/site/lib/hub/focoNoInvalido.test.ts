import { describe, expect, it } from 'bun:test'
import { deveFocar, focarPrimeiroInvalido } from './focoNoInvalido'

/**
 * Foco no primeiro campo inválido (anexo B da supertask de 29/09, item 68): ao salvar com erro, o
 * foco vai ao primeiro campo marcado, e o leitor de tela lê o campo e o erro dele.
 */
describe('hub · foco no primeiro inválido', () => {
	it('foca quando aparece um erro novo', () => {
		expect(deveFocar('', 'cpf')).toBe(true)
		expect(deveFocar('cpf', 'cpf,nome')).toBe(true)
	})

	it('não foca quando os erros não mudaram nem quando sumiram', () => {
		expect(deveFocar('cpf', 'cpf')).toBe(false)
		expect(deveFocar('cpf', '')).toBe(false)
		expect(deveFocar('', '')).toBe(false)
	})

	it('foca o primeiro elemento marcado com aria-invalid', () => {
		const focados: string[] = []
		const raiz = {
			querySelector: (seletor: string) =>
				seletor === '[aria-invalid="true"]' ? { focus: () => focados.push('cpf') } : null,
		}
		expect(focarPrimeiroInvalido(raiz)).toBe(true)
		expect(focados).toEqual(['cpf'])
	})

	it('sem campo marcado, não faz nada', () => {
		expect(focarPrimeiroInvalido({ querySelector: () => null })).toBe(false)
	})
})

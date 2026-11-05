import { describe, expect, it } from 'bun:test'
import { Papel } from './Papel'
import { MODO_CORRETOR, papelEfetivo } from './papelEfetivo'

/** Task 118, passo 3 (C-1): o modo corretor só existe para a gerente, e só com o valor exato do cabeçalho. */
describe('papelEfetivo', () => {
	it('a gerente no modo age como corretor, e o papel real fica guardado', () => {
		expect(papelEfetivo(Papel.GERENTE, MODO_CORRETOR)).toEqual({
			papel: Papel.CORRETOR,
			papelReal: Papel.GERENTE,
		})
	})

	it('sem o cabeçalho, ou com outro valor, a gerente segue gerente', () => {
		for (const modo of [undefined, '', 'CORRETOR', 'corretor ', 'gerente']) {
			expect(papelEfetivo(Papel.GERENTE, modo)).toEqual({ papel: Papel.GERENTE })
		}
	})

	it('o cabeçalho não muda nenhum outro papel', () => {
		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.FINANCEIRO, Papel.CLIENTE]) {
			expect(papelEfetivo(papel, MODO_CORRETOR)).toEqual({ papel })
		}
	})
})

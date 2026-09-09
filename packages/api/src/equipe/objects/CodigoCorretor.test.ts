import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ALFABETO, CodigoCorretor, TAMANHO_DO_CODIGO } from './CodigoCorretor'

describe('CodigoCorretor', () => {
	it('gera com o tamanho combinado', () => {
		expect(CodigoCorretor.gerar().value).toHaveLength(TAMANHO_DO_CODIGO)
	})

	it('nunca usa caractere de leitura ambígua', () => {
		const ambiguos = ['0', 'O', '1', 'I', 'L', 'U']

		for (const proibido of ambiguos) {
			expect(ALFABETO).not.toContain(proibido)
		}
	})

	it('gera sempre dentro do alfabeto', () => {
		for (let i = 0; i < 200; i++) {
			for (const caractere of CodigoCorretor.gerar().value) {
				expect(ALFABETO).toContain(caractere)
			}
		}
	})

	/** Não é prova de aleatoriedade — é o mínimo que um gerador constante reprova. */
	it('não devolve sempre o mesmo código', () => {
		const gerados = new Set(Array.from({ length: 50 }, () => CodigoCorretor.gerar().value))

		expect(gerados.size).toBeGreaterThan(1)
	})

	it('aceita um código já emitido', () => {
		expect(new CodigoCorretor('A2B3C4').value).toBe('A2B3C4')
	})

	it('recusa caractere fora do alfabeto, que é como um O vira zero na digitação', async () => {
		const { error } = await tryCatchAsync(async () => new CodigoCorretor('A0B3C4'))

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})

	it('recusa tamanho diferente do combinado', async () => {
		const { error } = await tryCatchAsync(async () => new CodigoCorretor('A2B3C'))

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})

	it('recusa minúscula: o código é ditado por telefone e escrito em caixa alta', async () => {
		const { error } = await tryCatchAsync(async () => new CodigoCorretor('a2b3c4'))

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})
})

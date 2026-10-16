import { describe, expect, it } from 'bun:test'
import { criarTravaUnica } from './acaoUnica'

describe('criarTravaUnica (duplo toque nos botões que chamam a API)', () => {
	it('dois toques no mesmo tick executam a ação uma vez só', async () => {
		let chamadas = 0
		const trava = criarTravaUnica()
		const acao = async () => {
			chamadas++
			await new Promise(r => setTimeout(r, 5))
			return 'ok'
		}
		const [a, b] = await Promise.all([trava.executar(acao), trava.executar(acao)])
		expect(chamadas).toBe(1)
		expect([a, b]).toEqual([{ executou: true, valor: 'ok' }, { executou: false }])
	})

	it('a trava solta no fim, também quando a ação falha', async () => {
		const trava = criarTravaUnica()
		await trava
			.executar(async () => {
				throw new Error('x')
			})
			.catch(() => {})
		expect(trava.ocupada()).toBe(false)
		expect(await trava.executar(async () => 1)).toEqual({ executou: true, valor: 1 })
	})
})

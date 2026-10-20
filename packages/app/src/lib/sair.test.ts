import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from '../api/erros'
import { sair } from './sair'

describe('sair', () => {
	it('na ordem: aparelho, sessão na API, cofre', async () => {
		const passos: string[] = []
		await sair({
			removerAparelho: async () => void passos.push('aparelho'),
			refresh: async () => 'r1',
			encerrarNaApi: async r => void passos.push(`encerrar ${r}`),
			apagar: async () => void passos.push('apagar'),
		})
		expect(passos).toEqual(['aparelho', 'encerrar r1', 'apagar'])
	})

	it('sem rede, ou com a API recusando cada passo, a sessão local some do mesmo jeito (Review Focus 3)', async () => {
		let apagou = false
		await sair({
			removerAparelho: () => Promise.reject(new Error('rede')),
			refresh: () => Promise.reject(new Error('cofre')),
			encerrarNaApi: () => Promise.reject(new Error('401')),
			apagar: async () => {
				apagou = true
			},
		})
		expect(apagou).toBe(true)
	})

	/** M2 da revisão do plano: o refresh já girado por outra aba dá 401 no encerramento, e isso não é a sessão caindo. */
	it('o 401 do encerramento (refresh já girado) não interrompe o "Sair"', async () => {
		let apagou = false
		await sair({
			removerAparelho: async () => undefined,
			refresh: async () => 'r-velho',
			encerrarNaApi: () => Promise.reject(new ErroDaApi(401, 'SESSAO_INVALIDA')),
			apagar: async () => {
				apagou = true
			},
		})
		expect(apagou).toBe(true)
	})

	it('sem refresh guardado, não chama a API', async () => {
		let chamou = false
		await sair({
			removerAparelho: async () => {},
			refresh: async () => null,
			encerrarNaApi: async () => {
				chamou = true
			},
			apagar: async () => {},
		})
		expect(chamou).toBe(false)
	})
})

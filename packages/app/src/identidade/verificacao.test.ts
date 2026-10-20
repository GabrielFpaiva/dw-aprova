import { describe, expect, it } from 'bun:test'
import { type SdkDaDidit, verificarPeloProvedor } from './verificacao'

/** O SDK de mentira: guarda o que a verificação pediu e termina com o resultado do teste. */
function sdk(fim: (onComplete: (r: { type: string }) => void) => void) {
	const pedidos: unknown[] = []
	const shared: SdkDaDidit['DiditSdk']['shared'] = {
		onComplete: undefined,
		startVerification(opcoes) {
			pedidos.push(opcoes)
			fim(r => shared.onComplete?.(r as never))
		},
	}
	return { carregar: async () => ({ DiditSdk: { shared } }) as SdkDaDidit, pedidos }
}

describe('a verificação pelo provedor (04A)', () => {
	it('com o Mock da API não há tela da Didit, e o SDK nem carrega', async () => {
		let carregou = false
		const fim = await verificarPeloProvedor('MOCK', 'mock:s1', async () => {
			carregou = true
			throw new Error('não devia carregar')
		})
		expect(fim).toBe('concluida')
		expect(carregou).toBe(false)
	})

	it('a Didit abre em modal com o url da sessão, fecha sozinha no fim e pede confirmação para sair', async () => {
		const s = sdk(fim => fim({ type: 'completed' }))
		expect(await verificarPeloProvedor('DIDIT', 'https://verify.didit.me/session/x', s.carregar)).toBe(
			'concluida',
		)
		expect(s.pedidos).toEqual([
			{
				url: 'https://verify.didit.me/session/x',
				configuration: { closeModalOnComplete: true, showExitConfirmation: true },
			},
		])
	})

	it('fechar o modal é cancelada; erro do SDK é falhou', async () => {
		expect(await verificarPeloProvedor('DIDIT', 'u', sdk(fim => fim({ type: 'cancelled' })).carregar)).toBe(
			'cancelada',
		)
		expect(await verificarPeloProvedor('DIDIT', 'u', sdk(fim => fim({ type: 'failed' })).carregar)).toBe(
			'falhou',
		)
	})

	it('o SDK que não carrega (sem rede) ou que quebra ao abrir é falhou, nunca uma espera sem fim', async () => {
		expect(
			await verificarPeloProvedor('DIDIT', 'u', async () => {
				throw new TypeError('Failed to fetch dynamically imported module')
			}),
		).toBe('falhou')
		expect(
			await verificarPeloProvedor(
				'DIDIT',
				'u',
				sdk(() => {
					throw new Error('url inválida')
				}).carregar,
			),
		).toBe('falhou')
	})
})

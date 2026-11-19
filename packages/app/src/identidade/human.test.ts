import { beforeEach, describe, expect, it, mock } from 'bun:test'

/**
 * A borda da Human com uma Human de mentira que falha como a de verdade (revisão final da task 29): o aquecimento que a
 * CSP da web trava sem erro, e o modelo que não baixou sem rejeitar o `load`.
 */
const MODELOS = ['blazeface', 'facemesh', 'faceres', 'antispoof', 'liveness']
const estado = { faltando: [] as string[], aquecimentoTrava: false, zerou: 0 }

mock.module('@vladmandic/human', () => ({
	Human: class {
		models = {
			stats: () => ({
				modelStats: MODELOS.map(name => ({ name, loaded: !estado.faltando.includes(name) })),
			}),
		}
		async load() {}
		// o `fetch('data:…')` do aquecimento cai na CSP, dentro de um `new Promise(async …)`: a promessa nunca termina
		warmup() {
			return estado.aquecimentoTrava ? new Promise(() => {}) : Promise.resolve()
		}
		reset() {
			estado.zerou++
		}
	},
}))

// importada depois do `mock.module`, a cada chamada
const carregarHuman = async () => (await import('./human')).carregarHuman()

describe('carregarHuman', () => {
	beforeEach(() => {
		estado.faltando = []
		estado.aquecimentoTrava = false
		estado.zerou = 0
	})

	it('carrega sem depender do aquecimento, que a CSP da web trava', async () => {
		estado.aquecimentoTrava = true
		// o prazo do próprio `it` não salva: com a promessa parada e nada no laço, o `bun test` fica preso
		const prazo = new Promise((_, falhar) => setTimeout(() => falhar(new Error('travou')), 500))
		await expect(Promise.race([carregarHuman(), prazo])).resolves.toBeDefined()
	})

	it('modelo que não baixou: falha, e zera a Human para a próxima tentativa baixar de novo', async () => {
		estado.faltando = ['faceres']
		await expect(carregarHuman()).rejects.toThrow()
		expect(estado.zerou).toBe(1)

		estado.faltando = []
		await expect(carregarHuman()).resolves.toBeDefined()
	})
})

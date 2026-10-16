import { describe, expect, it } from 'bun:test'
import { cofreDoNavegador, cofreSeguro } from './cofre'

describe('cofreDoNavegador', () => {
	it('guarda, lê e apaga', async () => {
		const mapa = new Map<string, string>()
		const cofre = cofreDoNavegador({
			getItem: k => mapa.get(k) ?? null,
			setItem: (k, v) => void mapa.set(k, v),
			removeItem: k => void mapa.delete(k),
		})
		await cofre.gravar('r1')
		expect(await cofre.ler()).toBe('r1')
		await cofre.apagar()
		expect(await cofre.ler()).toBeNull()
	})

	it('armazenamento que lança (aba anônima, cota) vira "sem sessão", nunca erro', async () => {
		const quebrado = {
			getItem: () => {
				throw new Error('SecurityError')
			},
			setItem: () => {
				throw new Error('QuotaExceeded')
			},
			removeItem: () => {
				throw new Error('SecurityError')
			},
		}
		const cofre = cofreDoNavegador(quebrado)
		await cofre.gravar('r1')
		expect(await cofre.ler()).toBeNull()
		await cofre.apagar()
	})
})

describe('cofreSeguro (o plugin do Android)', () => {
	it('guarda, lê e apaga pelo plugin', async () => {
		const mapa = new Map<string, string>()
		const cofre = cofreSeguro({
			get: async k => mapa.get(k) ?? null,
			set: async (k, v) => void mapa.set(k, v as string),
			remove: async k => mapa.delete(k),
		})
		await cofre.gravar('r1')
		expect(await cofre.ler()).toBe('r1')
		await cofre.apagar()
		expect(await cofre.ler()).toBeNull()
	})

	it('plugin que lança (Keystore, chave ausente) vira "sem sessão", nunca erro na guarda', async () => {
		const falha = async () => {
			throw new Error('KeyStore')
		}
		const cofre = cofreSeguro({ get: falha, set: falha, remove: falha })
		await cofre.gravar('r1')
		expect(await cofre.ler()).toBeNull()
		await cofre.apagar()
	})

	it('valor que não é texto (o plugin devolve o JSON parseado) não vira refresh', async () => {
		const cofre = cofreSeguro({ get: async () => 123, set: async () => {}, remove: async () => true })
		expect(await cofre.ler()).toBeNull()
	})
})

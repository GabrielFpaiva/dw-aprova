import { describe, expect, it } from 'bun:test'
import { cofreDoNavegador, cofreSeguro, ErroDoCofre } from './cofre'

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

	it('leitura que lança (Keychain ou Keystore indisponível) lança ErroDoCofre: não é "sem sessão"', async () => {
		const cofre = cofreSeguro({
			get: async () => {
				throw new Error('KeyStore')
			},
			set: async () => {},
			remove: async () => true,
		})
		await expect(cofre.ler()).rejects.toBeInstanceOf(ErroDoCofre)
	})

	it('get que resolve null é "sem sessão"', async () => {
		const cofre = cofreSeguro({ get: async () => null, set: async () => {}, remove: async () => true })
		expect(await cofre.ler()).toBeNull()
	})

	it('gravar que falha uma vez tenta de novo e grava', async () => {
		const mapa = new Map<string, string>()
		let falhas = 1
		const cofre = cofreSeguro({
			get: async k => mapa.get(k) ?? null,
			set: async (k, v) => {
				if (falhas-- > 0) throw new Error('Keychain ocupado')
				mapa.set(k, v)
			},
			remove: async () => true,
		})
		await cofre.gravar('r1')
		expect(await cofre.ler()).toBe('r1')
	})

	it('gravar lança ErroDoCofre depois de 3 tentativas', async () => {
		let tentativas = 0
		const cofre = cofreSeguro({
			get: async () => null,
			set: async () => {
				tentativas++
				throw new Error('Keychain')
			},
			remove: async () => true,
		})
		await expect(cofre.gravar('r1')).rejects.toBeInstanceOf(ErroDoCofre)
		expect(tentativas).toBe(3)
	})

	it('apagar que lança não sobe erro (o "Sair" segue)', async () => {
		const cofre = cofreSeguro({
			get: async () => null,
			set: async () => {},
			remove: async () => {
				throw new Error('Keychain')
			},
		})
		await cofre.apagar()
	})

	it('valor que não é texto (o plugin devolve o JSON parseado) não vira refresh', async () => {
		const cofre = cofreSeguro({ get: async () => 123, set: async () => {}, remove: async () => true })
		expect(await cofre.ler()).toBeNull()
	})
})

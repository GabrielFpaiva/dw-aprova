import { describe, expect, it } from 'bun:test'
import {
	acaoDoModo,
	CHAVE_DO_MODO,
	cabecalhosDoModo,
	entrarNoModoCorretor,
	limparModo,
	noModoCorretor,
} from './modo'

function armazem(inicial: Record<string, string> = {}) {
	const dados = new Map(Object.entries(inicial))
	return {
		dados,
		getItem: (k: string) => dados.get(k) ?? null,
		setItem: (k: string, v: string) => void dados.set(k, v),
		removeItem: (k: string) => void dados.delete(k),
	}
}

const quebrado = {
	getItem: () => {
		throw new Error('bloqueado')
	},
	setItem: () => {
		throw new Error('bloqueado')
	},
	removeItem: () => {
		throw new Error('bloqueado')
	},
}

/** Task 118, passo 3 (C-8): o modo corretor da gerente mora no navegador e vai à API num cabeçalho. */
describe('modo corretor no navegador', () => {
	it('entra, manda o cabeçalho e sai', () => {
		const a = armazem()
		expect(noModoCorretor(a)).toBe(false)
		expect(cabecalhosDoModo(a)).toEqual({})

		entrarNoModoCorretor(a)
		expect(a.dados.get(CHAVE_DO_MODO)).toBe('corretor')
		expect(noModoCorretor(a)).toBe(true)
		expect(cabecalhosDoModo(a)).toEqual({ 'X-Hub-Modo': 'corretor' })

		limparModo(a)
		expect(noModoCorretor(a)).toBe(false)
		expect(cabecalhosDoModo(a)).toEqual({})
	})

	it('outro valor na chave não é o modo', () => {
		expect(cabecalhosDoModo(armazem({ [CHAVE_DO_MODO]: 'gerente' }))).toEqual({})
	})

	it('sem armazenamento (modo privado, bloqueado), o modo fica desligado, sem lançar', () => {
		expect(noModoCorretor(quebrado)).toBe(false)
		expect(cabecalhosDoModo(quebrado)).toEqual({})
		expect(() => entrarNoModoCorretor(quebrado)).not.toThrow()
		expect(() => limparModo(quebrado)).not.toThrow()
	})

	it('sem argumento e sem localStorage (o servidor), desligado e sem lançar', () => {
		expect(typeof localStorage).toBe('undefined')
		expect(cabecalhosDoModo()).toEqual({})
		expect(() => limparModo()).not.toThrow()
	})
})

/** C-12: a chave só vale com a API confirmando; sem a confirmação, sai uma vez. */
describe('acaoDoModo', () => {
	it('chave sem a confirmação da API: limpa e recarrega', () => {
		for (const perfil of [
			{ noModoCorretor: false },
			{},
			{ noModoCorretor: false, podeAtuarComoCorretor: false },
		]) {
			expect(acaoDoModo(true, perfil)).toBe('limpar-e-recarregar')
		}
	})

	it('chave confirmada, sem chave, ou o perfil ainda não lido: nada', () => {
		expect(acaoDoModo(true, { noModoCorretor: true })).toBe('nada')
		expect(acaoDoModo(false, { noModoCorretor: false })).toBe('nada')
		expect(acaoDoModo(true, null)).toBe('nada')
	})
})

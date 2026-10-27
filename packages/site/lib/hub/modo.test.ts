import { describe, expect, it } from 'bun:test'
import {
	acaoDoModo,
	CHAVE_DO_MODO,
	cabecalhosDoModo,
	entrarNoModoCorretor,
	limparModo,
	noModoCorretor,
	trocarDeModo,
	voltarAoModoGerente,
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

describe('trocarDeModo', () => {
	it('com destino, recarrega nele (o aviso da A02 abre a B02)', () => {
		const a = armazem()
		const destinos: string[] = []
		trocarDeModo(true, '/dwhub/leads', a, { replace: d => destinos.push(String(d)) })
		expect(noModoCorretor(a)).toBe(true)
		expect(destinos).toEqual(['/dwhub/leads'])
	})

	it('entra no modo e recarrega em /dwhub por replace', () => {
		const a = armazem()
		const destinos: string[] = []
		trocarDeModo(true, undefined, a, { replace: d => destinos.push(String(d)) })
		expect(noModoCorretor(a)).toBe(true)
		expect(destinos).toEqual(['/dwhub'])
	})

	it('sai do modo e recarrega em /dwhub', () => {
		const a = armazem({ [CHAVE_DO_MODO]: 'corretor' })
		const destinos: string[] = []
		trocarDeModo(false, undefined, a, { replace: d => destinos.push(String(d)) })
		expect(noModoCorretor(a)).toBe(false)
		expect(destinos).toEqual(['/dwhub'])
	})
})

describe('voltarAoModoGerente', () => {
	it('sai do modo e reabre a tela recusada', () => {
		const a = armazem({ [CHAVE_DO_MODO]: 'corretor' })
		const destinos: string[] = []
		voltarAoModoGerente('/dwhub/equipe?aba=1', a, {
			replace: d => destinos.push(String(d)),
		})
		expect(noModoCorretor(a)).toBe(false)
		expect(destinos).toEqual(['/dwhub/equipe?aba=1'])
	})

	it('com um destino de fora do Hub, ou de entrada, vai ao início', () => {
		const destinos: string[] = []
		for (const busca of ['', 'https://mal.test', '//mal.test', '/dwhub/sem-permissao'])
			voltarAoModoGerente(busca, armazem(), { replace: d => destinos.push(String(d)) })
		expect(destinos).toEqual(['/dwhub', '/dwhub', '/dwhub', '/dwhub'])
	})
})

import { describe, expect, it } from 'bun:test'
import { VALIDADE_DA_LEITURA_MS } from './api'
import { comPapelVigente, esperaDaNovaTentativa, esperaDoPerfil, usaOPerfilDoLogin } from './perfil'

describe('hub · perfil', () => {
	/** Uma falha passageira de `/equipe/me` não pode virar "sem perfil" até o F5 (review da PR #108). */
	it('tenta de novo duas vezes, cada vez esperando mais', () => {
		expect(esperaDaNovaTentativa(0)).toBe(600)
		expect(esperaDaNovaTentativa(1)).toBe(1200)
	})
	it('depois disso, desiste e deixa a tela decidir', () => {
		expect(esperaDaNovaTentativa(2)).toBeNull()
	})
})

/**
 * Task 106.9 (C-C10): o layout de `(protegido)` decide aqui se relê o perfil. A conta desativada não é falha
 * passageira: com o Hub já indo ao aviso, tentar de novo só gravaria outro `acesso_negado`.
 */
describe('hub · a nova tentativa do perfil no layout', () => {
	it('sem erro, nenhuma', () => {
		expect(esperaDoPerfil({ erro: false, indoAoAviso: false, tentativas: 0 })).toBeNull()
	})

	it('com o erro passageiro, a espera da nova tentativa', () => {
		expect(esperaDoPerfil({ erro: true, indoAoAviso: false, tentativas: 0 })).toBe(600)
		expect(esperaDoPerfil({ erro: true, indoAoAviso: false, tentativas: 2 })).toBeNull()
	})

	it('com a trava em "aviso" (conta desativada), nenhuma nova tentativa', () => {
		for (const tentativas of [0, 1])
			expect(esperaDoPerfil({ erro: true, indoAoAviso: true, tentativas })).toBeNull()
	})
})

/**
 * O layout do Hub não relê ao abrir o perfil que o login acabou de ler (D-15): é a mesma leitura, e desde
 * 604d1d77 o Hub lia `/equipe/me` duas vezes ao entrar. Vale pelo mesmo prazo do cache das leituras.
 */
describe('hub · o perfil lido no login dispensa a leitura do layout', () => {
	const agora = 1_000_000
	const caminho = '/equipe/me'

	it('sem leitura no login, o layout lê', () => {
		expect(usaOPerfilDoLogin({ caminho, lidoNoLoginEm: null, temDado: true, agora })).toBe(false)
	})

	it('lido no login há pouco e no cache, o layout não lê', () => {
		expect(usaOPerfilDoLogin({ caminho, lidoNoLoginEm: agora, temDado: true, agora })).toBe(true)
		expect(
			usaOPerfilDoLogin({ caminho, lidoNoLoginEm: agora - VALIDADE_DA_LEITURA_MS + 1, temDado: true, agora }),
		).toBe(true)
	})

	it('passado o prazo do cache, o layout lê', () => {
		expect(
			usaOPerfilDoLogin({ caminho, lidoNoLoginEm: agora - VALIDADE_DA_LEITURA_MS, temDado: true, agora }),
		).toBe(false)
	})

	it('sem o perfil no cache, o layout lê mesmo com a marca do login', () => {
		expect(usaOPerfilDoLogin({ caminho, lidoNoLoginEm: agora, temDado: false, agora })).toBe(false)
	})

	it('outro caminho, com a marca do login recente e dado no cache, lê ao abrir: a marca é só do perfil', () => {
		for (const outro of ['/equipe/me/whatsapp', '/hub/admin/clientes', '/equipe'])
			expect(usaOPerfilDoLogin({ caminho: outro, lidoNoLoginEm: agora, temDado: true, agora })).toBe(false)
	})
})

/**
 * Task 59: a Vercel e o Render sobem em momentos diferentes. Com o site novo e a API de antes da
 * 0048, `GET /equipe/me` ainda diz `DONO`: o site lê o Gerente nele, senão o Gerente cai no "sem
 * permissão" até a API subir.
 */
describe('perfil com o papel de hoje', () => {
	it('o DONO da API de antes vira GERENTE', () => {
		expect(comPapelVigente({ id: '1', nome: 'Ana', papel: 'DONO' })).toEqual({
			id: '1',
			nome: 'Ana',
			papel: 'GERENTE',
		})
	})

	it('os outros passam como vieram', () => {
		const corretor = { id: '2', nome: 'Rui', papel: 'CORRETOR' } as const
		expect(comPapelVigente(corretor)).toEqual(corretor)
	})
})

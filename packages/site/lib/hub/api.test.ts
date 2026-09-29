import { describe, expect, it } from 'bun:test'
import {
	codigoDoErro,
	detalhesDoErro,
	estadoDoCache,
	invalidaOCache,
	releAposEscrita,
	reviverDatas,
} from './api'

const ler = (json: string) => JSON.parse(json, reviverDatas)

describe('hub · datas que chegam da API', () => {
	it('campo terminado em Em, Desde ou Acesso vira Date', () => {
		const corpo = ler('{"criadaEm":"2026-09-21T15:00:00.000Z","ultimoAcesso":"2026-09-20T10:00:00.000Z"}')
		expect(corpo.criadaEm).toBeInstanceOf(Date)
		expect(corpo.ultimoAcesso).toBeInstanceOf(Date)
	})

	it('o `em` sozinho das linhas do tempo e da auditoria também vira Date', () => {
		const corpo = ler('{"etapas":[{"etapa":"SIMULACAO","em":"2026-08-20T12:00:00.000Z"},{"em":null}]}')
		expect(corpo.etapas[0].em).toBeInstanceOf(Date)
		expect(corpo.etapas[1].em).toBeNull()
	})

	it('texto que só parece data, em campo que não é de data, continua texto', () => {
		expect(ler('{"descricao":"2026-08-20T12:00 foi o dia"}').descricao).toBe('2026-08-20T12:00 foi o dia')
	})
})

describe('hub · código do erro que a API devolve', () => {
	/** A API responde `{ error: 'CODIGO' }` (`toHttpResponse`, em `packages/api`). */
	it('lê o código de `error`', () => {
		expect(codigoDoErro({ error: 'CLIENTE_JA_CADASTRADO' })).toBe('CLIENTE_JA_CADASTRADO')
	})

	it('corpo sem código, ou que não é objeto, dá null', () => {
		expect(codigoDoErro(null)).toBeNull()
		expect(codigoDoErro({})).toBeNull()
		expect(codigoDoErro('erro')).toBeNull()
		expect(codigoDoErro({ error: 42 })).toBeNull()
	})
})

describe('hub · o que o erro da API traz além do código', () => {
	/** A API junta ao código os `publicDetails` do erro (`toHttpResponse`): o `clienteId` do 409 da A14. */
	it('devolve os campos que não são o código', () => {
		expect(detalhesDoErro({ error: 'CLIENTE_JA_CADASTRADO', clienteId: 'c1' })).toEqual({ clienteId: 'c1' })
	})

	it('corpo só com o código, ou que não é objeto, não tem detalhe', () => {
		expect(detalhesDoErro({ error: 'CLIENTE_FORA_DA_CARTEIRA' })).toEqual({})
		expect(detalhesDoErro(null)).toEqual({})
		expect(detalhesDoErro('erro')).toEqual({})
		expect(detalhesDoErro([1, 2])).toEqual({})
	})
})

describe('hub · o estado da leitura a partir do cache', () => {
	const dados = { unidades: ['A-101'] }
	const erro = new Error('API respondeu 500')

	it('sem dado e sem erro, carregando', () => {
		expect(estadoDoCache({ data: undefined, error: undefined, isValidating: true })).toEqual({
			estado: 'carregando',
		})
		expect(estadoDoCache({ data: undefined, error: undefined, isValidating: false })).toEqual({
			estado: 'carregando',
		})
	})

	/** Voltar a uma tela já lida, ou o `recarregar` depois de uma ação: o dado fica até o novo chegar. */
	it('com dado no cache, pronta — mesmo relendo por trás', () => {
		expect(estadoDoCache({ data: dados, error: undefined, isValidating: true })).toEqual({
			estado: 'pronta',
			dados,
		})
	})

	it('erro sem dado lido, erro', () => {
		expect(estadoDoCache({ data: undefined, error: erro, isValidating: false })).toEqual({
			estado: 'erro',
			erro,
		})
	})

	/**
	 * Auditoria de 29/09: a ação deu certo, a releitura que vem depois falhou, e a tela inteira virava
	 * "Não foi possível carregar" — a pessoa achava que a ação tinha falhado e repetia.
	 */
	it('releitura que falha não troca o dado lido pelo erro', () => {
		expect(estadoDoCache({ data: dados, error: erro, isValidating: false })).toEqual({
			estado: 'pronta',
			dados,
		})
	})

	/**
	 * O layout relê o perfil depois de uma falha e espera a releitura: se o erro antigo continuasse
	 * valendo durante ela, a splash sairia antes da resposta e o `ExigePapel` mandaria para
	 * sem-permissão.
	 */
	it('erro com nova tentativa em curso volta a carregando, ou mostra o dado que havia', () => {
		expect(estadoDoCache({ data: undefined, error: erro, isValidating: true })).toEqual({
			estado: 'carregando',
		})
		expect(estadoDoCache({ data: dados, error: erro, isValidating: true })).toEqual({
			estado: 'pronta',
			dados,
		})
	})
})

describe('hub · o que uma chamada faz com o cache', () => {
	it('leitura não invalida nada', () => {
		expect(invalidaOCache(undefined)).toBe(false)
		expect(invalidaOCache('GET')).toBe(false)
	})

	/** Depois de uma ação que deu certo, toda tela lida pode ter mudado: relê em vez de mostrar o velho. */
	it('escrita invalida', () => {
		expect(invalidaOCache('POST')).toBe(true)
		expect(invalidaOCache('PATCH')).toBe(true)
		expect(invalidaOCache('PUT')).toBe(true)
	})

	/**
	 * Auditoria de 29/09: o perfil (`/equipe/me`) não muda com as ações do Hub, e relê-lo a cada
	 * escrita só dava chance de a falha dele desmontar a tela pelo `ExigePapel`.
	 */
	it('a escrita relê as telas, não o perfil', () => {
		expect(releAposEscrita('/hub/corretor/negociacoes/n1')).toBe(true)
		expect(releAposEscrita('/hub/admin/clientes')).toBe(true)
		expect(releAposEscrita('/equipe/me')).toBe(false)
	})
})

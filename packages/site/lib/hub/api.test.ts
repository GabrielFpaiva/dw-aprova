import { describe, expect, it } from 'bun:test'
import { codigoDoErro, detalhesDoErro, estadoAoLer, reviverDatas } from './api'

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

describe('hub · o estado enquanto a leitura refaz', () => {
	const pronta = { estado: 'pronta' as const, dados: { unidades: ['A-101'] } }

	/** O `recarregar` depois de uma ação: o dado continua na tela até o novo chegar. */
	it('o mesmo caminho mantém o dado pronto', () => {
		expect(estadoAoLer(pronta, true)).toBe(pronta)
	})

	/**
	 * Caminho novo (outro empreendimento na troca de unidade da B08): o dado anterior é de outra
	 * coisa e sai da tela, para ninguém escolher a unidade de A com B selecionado.
	 */
	it('caminho novo, ou nulo, volta a carregando', () => {
		expect(estadoAoLer(pronta, false)).toEqual({ estado: 'carregando' })
		expect(estadoAoLer({ estado: 'carregando' }, true)).toEqual({ estado: 'carregando' })
	})
})

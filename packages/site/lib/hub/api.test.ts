import { describe, expect, it } from 'bun:test'
import { reviverDatas } from './api'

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

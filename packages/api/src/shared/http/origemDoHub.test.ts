import { describe, expect, it } from 'bun:test'
import { origemDoHub } from './origemDoHub'

/**
 * Task 102.1: quem monta o link do Hub já põe o `/dwhub` (`linkDoConvite`, `linkNoHub`). Um `HUB_URL` com
 * `/dwhub` no fim deixava todo link em `/dwhub/dwhub/…`, 404 sem erro nenhum na API.
 */
describe('origemDoHub', () => {
	it('só a origem fica como está', () => {
		expect(origemDoHub('https://www.dwimoveisjp.com.br')).toBe('https://www.dwimoveisjp.com.br')
	})

	it('tira a barra do fim', () => {
		expect(origemDoHub('https://www.dwimoveisjp.com.br/')).toBe('https://www.dwimoveisjp.com.br')
	})

	it('tira o /dwhub do fim, com ou sem barra depois', () => {
		expect(origemDoHub('https://www.dwimoveisjp.com.br/dwhub')).toBe('https://www.dwimoveisjp.com.br')
		expect(origemDoHub('https://www.dwimoveisjp.com.br/dwhub/')).toBe('https://www.dwimoveisjp.com.br')
	})

	it('não mexe em outro caminho', () => {
		expect(origemDoHub('https://www.dwimoveisjp.com.br/hub')).toBe('https://www.dwimoveisjp.com.br/hub')
	})

	it('host de um rótulo só chamado dwhub fica como está (review da #298)', () => {
		expect(origemDoHub('http://dwhub')).toBe('http://dwhub')
		expect(origemDoHub('http://dwhub/')).toBe('http://dwhub')
		expect(origemDoHub('http://dwhub:3000/dwhub')).toBe('http://dwhub:3000')
	})

	/** Sem argumento, ela lê o `HUB_URL` do ambiente: o teste o tira e devolve, para não depender de quem roda. */
	it('sem HUB_URL (ou vazia), o site local', () => {
		const hubUrl = process.env.HUB_URL
		delete process.env.HUB_URL
		try {
			expect(origemDoHub()).toBe('http://localhost:3000')
			expect(origemDoHub(undefined)).toBe('http://localhost:3000')
			expect(origemDoHub('  ')).toBe('http://localhost:3000')
		} finally {
			if (hubUrl !== undefined) process.env.HUB_URL = hubUrl
		}
	})
})

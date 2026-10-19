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

	it('sem HUB_URL (ou vazia), o site local', () => {
		expect(origemDoHub(undefined)).toBe('http://localhost:3000')
		expect(origemDoHub('  ')).toBe('http://localhost:3000')
	})
})

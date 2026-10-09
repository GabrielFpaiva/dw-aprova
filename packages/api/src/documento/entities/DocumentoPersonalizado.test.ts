import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { DocumentoPersonalizado } from './DocumentoPersonalizado'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'

const abrir = (nome: string, descricao: string) =>
	DocumentoPersonalizado.criar({
		clienteId: CLIENTE,
		negociacaoId: NEGOCIACAO,
		nome,
		descricao,
		criadoPor: CORRESPONDENTE,
	})

const erro = (fn: () => unknown) => {
	try {
		fn()
		return null
	} catch (e) {
		return e as BaseError
	}
}

/** Task 89: a vaga fora da lista padrão, com nome e descrição, que alguém pede ou preenche. */
describe('DocumentoPersonalizado', () => {
	it('guarda nome e descrição sem os espaços das pontas', () => {
		const vaga = abrir('  Declaração do empregador ', ' Com o salário de setembro  ')

		expect(vaga.nome).toBe('Declaração do empregador')
		expect(vaga.descricao).toBe('Com o salário de setembro')
		expect(vaga.criadoPor.value).toBe(CORRESPONDENTE)
	})

	it('nome em branco não abre vaga', () => {
		expect(erro(() => abrir('   ', 'qualquer'))?.code).toBe('DOCUMENTO_PERSONALIZADO_SEM_NOME')
	})

	it('descrição em branco também não: é ela que diz ao corretor o que pedir ao cliente', () => {
		expect(erro(() => abrir('Declaração', '  '))?.code).toBe('DOCUMENTO_PERSONALIZADO_SEM_DESCRICAO')
	})

	it('nome e descrição têm o tamanho do CHECK do banco', () => {
		expect(erro(() => abrir('x'.repeat(121), 'ok'))?.code).toBe('DOCUMENTO_PERSONALIZADO_SEM_NOME')
		expect(erro(() => abrir('ok', 'x'.repeat(501)))?.code).toBe('DOCUMENTO_PERSONALIZADO_SEM_DESCRICAO')
		expect(abrir('x'.repeat(120), 'x'.repeat(500)).nome).toHaveLength(120)
	})
})

describe('DocumentoPersonalizado e o banco', () => {
	it('os limites da entidade são os do CHECK de documento_personalizado', async () => {
		const { MAXIMO_DO_NOME_PERSONALIZADO, MAXIMO_DA_DESCRICAO_PERSONALIZADA } = await import(
			'@shared/db/drizzle/schema'
		)
		const { MAXIMO_DO_NOME, MAXIMO_DA_DESCRICAO } = await import('./DocumentoPersonalizado')

		expect(MAXIMO_DO_NOME).toBe(MAXIMO_DO_NOME_PERSONALIZADO)
		expect(MAXIMO_DA_DESCRICAO).toBe(MAXIMO_DA_DESCRICAO_PERSONALIZADA)
	})
})

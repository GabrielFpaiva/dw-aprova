import { describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { z } from 'zod'
import { toHttpResponse } from './HttpError'

const STATUS = { JORNADA_NAO_ENCONTRADA: 404 }

const zodErrorDe = (valor: unknown) => {
	const resultado = z.object({ clienteId: z.uuid() }).safeParse(valor)
	if (resultado.success) throw new Error('o teste precisa de uma entrada inválida')
	return resultado.error
}

describe('toHttpResponse', () => {
	it('mapeia um código de domínio conhecido para o status configurado', () => {
		const resposta = toHttpResponse(new BaseError('JORNADA_NAO_ENCONTRADA'), STATUS)

		expect(resposta.status).toBe(404)
		expect(resposta.body.error).toBe('JORNADA_NAO_ENCONTRADA')
	})

	it('trata erro de validação como 400', () => {
		const resposta = toHttpResponse(zodErrorDe({ clienteId: 'nao-e-uuid' }), STATUS)

		expect(resposta.status).toBe(400)
		expect(resposta.body.error).toBe('ENTRADA_INVALIDA')
	})

	it('devolve 500 para falha inesperada, como queda do banco', () => {
		const resposta = toHttpResponse(new Error('connection terminated unexpectedly'), STATUS)

		expect(resposta.status).toBe(500)
		expect(resposta.body.error).toBe('ERRO_INESPERADO')
	})

	it('devolve 500 para um BaseError de código não mapeado', () => {
		const resposta = toHttpResponse(new BaseError('CODIGO_QUE_NINGUEM_MAPEOU'), STATUS)

		expect(resposta.status).toBe(500)
	})

	it('não vaza a mensagem interna do erro', () => {
		const resposta = toHttpResponse(new Error('senha do banco: hunter2'), STATUS)

		expect(JSON.stringify(resposta.body)).not.toContain('hunter2')
	})

	it('devolve 500 para valores que nem são Error', () => {
		expect(toHttpResponse('string solta', STATUS).status).toBe(500)
		expect(toHttpResponse(undefined, STATUS).status).toBe(500)
	})
})

import { describe, expect, it } from 'bun:test'
import { createHmac } from 'node:crypto'
import { assinaturaValida } from './assinaturaDaMeta'

const SEGREDO = 'segredo-do-app'
const corpo = new TextEncoder().encode('{"object":"instagram","entry":[]}')
const assinar = (dados: Uint8Array, segredo = SEGREDO) =>
	`sha256=${createHmac('sha256', segredo).update(dados).digest('hex')}`

describe('assinaturaValida', () => {
	it('aceita o HMAC-SHA256 do corpo cru com o App Secret', () => {
		expect(assinaturaValida(corpo, assinar(corpo), SEGREDO)).toBe(true)
	})

	it('recusa a assinatura de outro segredo', () => {
		expect(assinaturaValida(corpo, assinar(corpo, 'outro'), SEGREDO)).toBe(false)
	})

	it('recusa a assinatura de outro corpo', () => {
		expect(assinaturaValida(corpo, assinar(new TextEncoder().encode('{}')), SEGREDO)).toBe(false)
	})

	it.each([
		['ausente', undefined],
		['sem o prefixo', assinar(corpo).slice('sha256='.length)],
		['com outro tamanho', `${assinar(corpo)}00`],
		['curta', 'sha256=ab'],
		['com caractere fora do hexa', assinar(corpo).replace(/.$/, 'z')],
		['vazia', ''],
	])('recusa a assinatura %s, sem lançar', (_, cabecalho) => {
		expect(assinaturaValida(corpo, cabecalho, SEGREDO)).toBe(false)
	})

	it('recusa tudo sem segredo configurado', () => {
		expect(assinaturaValida(corpo, assinar(corpo, ''), '')).toBe(false)
	})
})

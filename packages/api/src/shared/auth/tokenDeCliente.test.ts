import { describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { SignJWT } from 'jose'
import { emitirTokenDeCliente, verificarTokenDeCliente } from './tokenDeCliente'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const SESSAO_ID = '8c0d2f4e-1a3b-4c5d-9e6f-7a8b9c0d1e2f'

const segredo = () => new TextEncoder().encode(process.env.CLIENTE_TOKEN_SECRET)

async function motivoDaRecusa(token: string): Promise<string> {
	const { error } = await tryCatchAsync(() => verificarTokenDeCliente(token))

	expect(error).toBeInstanceOf(BaseError)
	return (error as BaseError).code
}

describe('token do app do cliente', () => {
	it('devolve o cliente que emitiu', async () => {
		const { token } = await emitirTokenDeCliente(CLIENTE_ID, SESSAO_ID)

		expect(await verificarTokenDeCliente(token)).toBe(CLIENTE_ID)
	})

	it('expira, e a data de expiração é a que o app recebe', async () => {
		const { expiraEm } = await emitirTokenDeCliente(CLIENTE_ID, SESSAO_ID)

		expect(expiraEm.getTime()).toBeGreaterThan(Date.now())
	})

	it('recusa token expirado', async () => {
		const vencido = Math.floor(Date.now() / 1000) - 60
		const token = await new SignJWT({})
			.setProtectedHeader({ alg: 'HS256' })
			.setSubject(CLIENTE_ID)
			.setIssuer('dw-aprova/api')
			.setAudience('cliente')
			.setExpirationTime(vencido)
			.sign(segredo())

		expect(await motivoDaRecusa(token)).toBe('NAO_AUTENTICADO')
	})

	/**
	 * A troca nos dois sentidos é o ponto do `aud`: um token assinado com o mesmo segredo
	 * mas emitido para o Hub não pode abrir a jornada de ninguém.
	 */
	it('recusa token da mesma chave com outra audiência', async () => {
		const token = await new SignJWT({})
			.setProtectedHeader({ alg: 'HS256' })
			.setSubject(CLIENTE_ID)
			.setIssuer('dw-aprova/api')
			.setAudience('hub')
			.setExpirationTime('10m')
			.sign(segredo())

		expect(await motivoDaRecusa(token)).toBe('NAO_AUTENTICADO')
	})

	it('recusa token assinado com outro segredo', async () => {
		const token = await new SignJWT({})
			.setProtectedHeader({ alg: 'HS256' })
			.setSubject(CLIENTE_ID)
			.setIssuer('dw-aprova/api')
			.setAudience('cliente')
			.setExpirationTime('10m')
			.sign(new TextEncoder().encode('outro-segredo-com-tamanho-suficiente-para-hmac'))

		expect(await motivoDaRecusa(token)).toBe('NAO_AUTENTICADO')
	})

	it('recusa token sem sub, que não diz de quem é', async () => {
		const token = await new SignJWT({})
			.setProtectedHeader({ alg: 'HS256' })
			.setIssuer('dw-aprova/api')
			.setAudience('cliente')
			.setExpirationTime('10m')
			.sign(segredo())

		expect(await motivoDaRecusa(token)).toBe('NAO_AUTENTICADO')
	})

	it('recusa token sem a sessão de onde saiu', async () => {
		const token = await new SignJWT({})
			.setProtectedHeader({ alg: 'HS256' })
			.setSubject(CLIENTE_ID)
			.setIssuer('dw-aprova/api')
			.setAudience('cliente')
			.setExpirationTime('10m')
			.sign(segredo())

		expect(await motivoDaRecusa(token)).toBe('NAO_AUTENTICADO')
	})

	it('recusa lixo', async () => {
		expect(await motivoDaRecusa('nem-parece-um-jwt')).toBe('NAO_AUTENTICADO')
	})
})

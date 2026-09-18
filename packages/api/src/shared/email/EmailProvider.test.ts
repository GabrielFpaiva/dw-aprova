import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { MockEmailProvider } from './MockEmailProvider'
import { ResendEmailProvider } from './ResendEmailProvider'


function codigo(error: unknown): string {
	return (error as BaseError).code
}

describe('MockEmailProvider', () => {
	it('registra o e-mail enviado', async () => {
		const provider = new MockEmailProvider()

		await provider.enviar({ para: 'corretor@dw.com', assunto: 'Novo interesse', html: '<p>oi</p>' })

		expect(provider.enviados).toHaveLength(1)
		expect(provider.enviados[0]?.para).toBe('corretor@dw.com')
	})

	it('recusa destinatário inválido', async () => {
		const provider = new MockEmailProvider()

		const { error } = await tryCatchAsync(() =>
			provider.enviar({ para: 'não é um e-mail', assunto: 'x', html: 'x' }),
		)

		expect(codigo(error)).toBe('DESTINATARIO_INVALIDO')
	})
})

describe('ResendEmailProvider', () => {
	it('exige a configuração em vez de enviar contra um remetente vazio', () => {
		const apiKey = process.env.RESEND_API_KEY
		const remetente = process.env.RESEND_FROM_EMAIL
		delete process.env.RESEND_API_KEY
		delete process.env.RESEND_FROM_EMAIL

		try {
			expect(() => new ResendEmailProvider()).toThrow('RESEND_API_KEY')
		} finally {
			if (apiKey !== undefined) process.env.RESEND_API_KEY = apiKey
			if (remetente !== undefined) process.env.RESEND_FROM_EMAIL = remetente
		}
	})
})

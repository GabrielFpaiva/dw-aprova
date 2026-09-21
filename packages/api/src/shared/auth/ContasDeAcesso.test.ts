import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { MockContasDeAcesso } from './MockContasDeAcesso'
import { Papel } from './Papel'

describe('MockContasDeAcesso', () => {
	it('devolve um id de conta utilizável como id de usuário', async () => {
		const contas = new MockContasDeAcesso()

		const id = await contas.criar({
			email: 'fulano@dwimoveisjp.com.br',
			senha: 'senha-boa-1234',
			papel: Papel.CORRETOR,
		})

		expect(id).toMatch(/^[0-9a-f-]{36}$/)
	})

	it('recusa o mesmo e-mail duas vezes, como o Auth recusa', async () => {
		const contas = new MockContasDeAcesso()
		await contas.criar({ email: 'fulano@dwimoveisjp.com.br', senha: 'senha-boa-1234', papel: Papel.CORRETOR })

		const { error } = await tryCatchAsync(() =>
			contas.criar({ email: 'fulano@dwimoveisjp.com.br', senha: 'outra-senha-1234', papel: Papel.CORRETOR }),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
	})

	it('registra o que criou, para o teste do aceite conferir', async () => {
		const contas = new MockContasDeAcesso()

		const id = await contas.criar({
			email: 'fulano@dwimoveisjp.com.br',
			senha: 'senha-boa-1234',
			papel: Papel.CORRETOR,
		})

		expect(contas.criadas.get('fulano@dwimoveisjp.com.br')).toBe(id)
	})
})

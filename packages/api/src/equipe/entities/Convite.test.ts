import { describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { Convite, hashDeToken } from './Convite'

const ADMIN = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novo = (validadeEmHoras?: number) =>
	Convite.create({
		nome: 'Fulano',
		email: 'fulano@dwimoveisjp.com.br',
		papel: Papel.CORRETOR,
		criadoPor: ADMIN,
		validadeEmHoras,
	})

describe('Convite', () => {
	it('guarda o hash, nunca o token em claro', () => {
		const { convite, token } = novo()

		expect(convite.tokenHash).toBe(hashDeToken(token))
		expect(convite.tokenHash).not.toBe(token)
	})

	it('emite token diferente a cada convite', () => {
		expect(novo().token).not.toBe(novo().token)
	})

	it('nasce pendente', () => {
		expect(novo().convite.aceitoEm).toBeNull()
	})

	it('aceitar carimba a data', () => {
		const { convite } = novo()

		convite.aceitar()

		expect(convite.aceitoEm).toBeInstanceOf(Date)
	})

	it('aceitar duas vezes falha na segunda, e a primeira data continua valendo', async () => {
		const { convite } = novo()
		convite.aceitar()
		const primeira = convite.aceitoEm

		const { error } = await tryCatchAsync(async () => convite.aceitar())

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
		expect(convite.aceitoEm).toBe(primeira)
	})

	it('token expirado falha com erro próprio, que é o que a tela distingue', async () => {
		const { convite } = novo(-1)

		const { error } = await tryCatchAsync(async () => convite.aceitar())

		expect((error as BaseError).code).toBe('CONVITE_EXPIRADO')
		expect(convite.aceitoEm).toBeNull()
	})

	/**
	 * Um convite usado e depois vencido responde "já utilizado": a orientação útil é
	 * "faça login", não "peça outro convite", que mandaria a pessoa pedir o que ela já tem.
	 */
	it('usado e vencido responde já utilizado', async () => {
		const { convite } = novo(1)
		convite.aceitar()

		const depoisDeVencer = new Date(Date.now() + 2 * 60 * 60 * 1000)
		const { error } = await tryCatchAsync(async () => convite.aceitar(depoisDeVencer))

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
	})

	it('restore revalida o que veio do banco', async () => {
		const { error } = await tryCatchAsync(async () =>
			Convite.restore({
				id: 'nao-e-uuid',
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				tokenHash: 'a'.repeat(64),
				expiraEm: new Date(),
				aceitoEm: null,
				criadoPor: ADMIN,
			}),
		)

		expect((error as BaseError).code).toBe('ID_INVALIDO')
	})
})

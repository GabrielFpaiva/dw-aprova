import { describe, expect, it } from 'bun:test'
import { DadosDoCorretor } from '@equipe/objects'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { Convite, hashDeToken } from './Convite'

const ADMIN = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const DADOS = new DadosDoCorretor({ creci: '12345-F', whatsapp: '83999124477', cpf: '52998224725' })

const novo = (validadeEmHoras?: number) =>
	Convite.create({
		nome: 'Fulano',
		email: 'fulano@dwimoveisjp.com.br',
		papel: Papel.CORRETOR,
		criadoPor: ADMIN,
		validadeEmHoras,
		dadosDoCorretor: DADOS,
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

	it('reemitir troca o token: o link antigo deixa de achar o convite', () => {
		const { convite, token } = novo()

		const novoToken = convite.reemitir()

		expect(novoToken).not.toBe(token)
		expect(convite.tokenHash).toBe(hashDeToken(novoToken))
		expect(convite.tokenHash).not.toBe(hashDeToken(token))
	})

	it('reemitir um convite vencido dá prazo novo, e o aceite volta a passar', () => {
		const { convite } = novo(-1)

		convite.reemitir()

		expect(convite.expiraEm.getTime()).toBeGreaterThan(Date.now())
		convite.aceitar()
		expect(convite.aceitoEm).toBeInstanceOf(Date)
	})

	it('reemitir mantém nome, e-mail e papel, que são a decisão de quem convidou', () => {
		const { convite } = novo()

		convite.reemitir()

		expect(convite.nome).toBe('Fulano')
		expect(convite.email).toBe('fulano@dwimoveisjp.com.br')
		expect(convite.papel).toBe(Papel.CORRETOR)
	})

	it('não reemite convite já aceito', async () => {
		const { convite } = novo()
		convite.aceitar()
		const hash = convite.tokenHash

		const { error } = await tryCatchAsync(async () => convite.reemitir())

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
		expect(convite.tokenHash).toBe(hash)
	})

	it('o convite de corretor guarda CRECI, WhatsApp e CPF para o aceite', () => {
		const { convite } = novo()

		expect(convite.dadosDoCorretor?.value).toEqual({
			creci: '12345-F',
			whatsapp: '83999124477',
			cpf: '52998224725',
		})
	})

	/** Alterações de 06/10: o Gerente convida só com nome e e-mail; os dados vêm no aceite. */
	it('o convite de corretor se cria sem os dados, que o corretor traz ao aceitar', () => {
		const { convite } = Convite.create({
			nome: 'Fulano',
			email: 'fulano@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
			criadoPor: ADMIN,
		})

		expect(convite.dadosDoCorretor).toBeNull()
	})

	it('nos outros papéis os dados de corretor não se guardam', () => {
		for (const papel of [Papel.CORRESPONDENTE, Papel.GERENTE]) {
			const { convite } = Convite.create({
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel,
				criadoPor: ADMIN,
				dadosDoCorretor: DADOS,
			})

			expect(convite.dadosDoCorretor).toBeNull()
		}
	})

	it('reemitir mantém os dados do corretor', () => {
		const { convite } = novo()

		convite.reemitir()

		expect(convite.dadosDoCorretor?.equals(DADOS)).toBe(true)
	})

	/** O convite de corretor de antes da 0051 não tem os dados, e segue podendo ser reenviado e aceito. */
	it('restore aceita o convite de corretor de antes, sem os dados', () => {
		const convite = Convite.restore({
			id: ADMIN,
			nome: 'Fulano',
			email: 'fulano@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
			tokenHash: 'a'.repeat(64),
			expiraEm: new Date(Date.now() + 60_000),
			aceitoEm: null,
			criadoPor: ADMIN,
		})

		expect(convite.dadosDoCorretor).toBeNull()
		convite.aceitar()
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

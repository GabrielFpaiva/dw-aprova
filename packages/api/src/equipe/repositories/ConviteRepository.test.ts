import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite, hashDeToken } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import type { Transaction } from '@shared/types/UnitOfWork'
import {
	CORRETOR_ID,
	DADOS_DE_CORRETOR,
	dadosDeCorretor,
	semearCorretores,
	TABELAS,
	TestBed,
	type TestMode,
} from '@test/support'

const convidar = (email: string, validadeEmHoras?: number) =>
	Convite.create({
		nome: 'Fulano',
		email,
		papel: Papel.CORRETOR,
		criadoPor: CORRETOR_ID,
		validadeEmHoras,
		dadosDoCorretor: dadosDeCorretor(),
	})

for (const modo of ['mock', 'integration'] as TestMode[]) {
	describe(`ConviteRepository (${modo})`, () => {
		let testBed: TestBed
		let convites: ConviteRepository

		/** O lock só existe dentro de transação; o mock não tem banco e ignora o `tx`. */
		const naTransacao = <T>(fn: (tx: Transaction) => Promise<T>): Promise<T> =>
			modo === 'integration' ? db.transaction(fn) : fn(undefined as unknown as Transaction)

		beforeEach(async () => {
			testBed = await TestBed.create(modo, { registries: [INSTANCE_REGISTRY], tables: TABELAS })
			await testBed.reset()
			if (modo === 'integration') await semearCorretores()
			convites = testBed.resolve(ConviteRepository)
		})

		afterAll(async () => {
			await testBed.destroy()
		})

		it('acha pelo hash do token, que é o que o link traz', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			const lido = await convites.findByTokenHash(hashDeToken(token))

			expect(lido?.id.value).toBe(convite.id.value)
			expect(lido?.papel).toBe(Papel.CORRETOR)
			expect(lido?.nome).toBe('Fulano')
		})

		it('guarda e devolve o CRECI, o WhatsApp e o CPF do convite de corretor', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			const lido = await convites.findByTokenHash(hashDeToken(token))

			expect(lido?.dadosDoCorretor?.value).toEqual(DADOS_DE_CORRETOR)
		})

		it('devolve sem os dados o convite que não os tem', async () => {
			const { convite, token } = Convite.create({
				nome: 'Fulana',
				email: 'fulana@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				criadoPor: CORRETOR_ID,
			})
			await convites.insert(convite)

			expect((await convites.findByTokenHash(hashDeToken(token)))?.dadosDoCorretor).toBeNull()
		})

		it('não acha por token errado', async () => {
			await convites.insert(convidar('fulano@dwimoveisjp.com.br').convite)

			expect(await convites.findByTokenHash(hashDeToken('chute'))).toBeNull()
		})

		it('acha o pendente por e-mail', async () => {
			const { convite } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			expect((await convites.findPendentePorEmail('fulano@dwimoveisjp.com.br'))?.id.value).toBe(
				convite.id.value,
			)
		})

		/** É o que permite reconvidar quem já entrou e saiu — ver o índice parcial da migration 0008. */
		it('convite aceito não conta como pendente', async () => {
			const { convite } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)
			convite.aceitar()
			await convites.save(convite)

			expect(await convites.findPendentePorEmail('fulano@dwimoveisjp.com.br')).toBeNull()
		})

		it('salva o aceite', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			convite.aceitar()
			await convites.save(convite)

			expect((await convites.findByTokenHash(hashDeToken(token)))?.aceitoEm).toBeInstanceOf(Date)
		})

		it('preserva o prazo, que é o que separa expirado de válido', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br', -1)
			await convites.insert(convite)

			const lido = await convites.findByTokenHash(hashDeToken(token))

			expect(lido?.expiraEm.getTime()).toBeLessThan(Date.now())
		})

		it('acha pelo id para atualizar, que é o que a linha da equipe traz', async () => {
			const { convite } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			const lido = await naTransacao(tx => convites.findByIdParaAtualizar(convite.id.value, tx))

			expect(lido?.email).toBe('fulano@dwimoveisjp.com.br')
		})

		it('não acha por id que não existe', async () => {
			const lido = await naTransacao(tx =>
				convites.findByIdParaAtualizar('00000000-0000-4000-8000-000000000000', tx),
			)

			expect(lido).toBeNull()
		})

		it('salva a reemissão: o token novo acha o convite, o antigo não', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br', -1)
			await convites.insert(convite)

			const novo = convite.reemitir()
			await convites.save(convite)

			expect(await convites.findByTokenHash(hashDeToken(token))).toBeNull()
			const lido = await convites.findByTokenHash(hashDeToken(novo))
			expect(lido?.expiraEm.getTime()).toBeGreaterThan(Date.now())
		})
	})
}

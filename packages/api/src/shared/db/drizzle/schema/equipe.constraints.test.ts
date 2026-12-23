import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { convite, usuario } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRETOR_ID,
	DADOS_DE_CORRETOR,
	semearContaDeAcesso,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'

const pendente = (email: string, aceitoEm: Date | null = null) => ({
	id: randomUUID(),
	nome: 'Fulano',
	email,
	papel: 'CORRETOR',
	tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'),
	expiraEm: new Date(Date.now() + 60_000),
	aceitoEm,
	criadoPor: CORRETOR_ID,
})

describe('constraints de convite', () => {
	let testBed: TestBed

	beforeEach(async () => {
		testBed = await TestBed.create('integration', { registries: [], tables: TABELAS })
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('recusa dois convites pendentes para o mesmo e-mail', async () => {
		await db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br'))

		const { error } = await tryCatchAsync(() =>
			db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br')),
		)

		/**
		 * O nome importa: `ConvidarUsuario` traduz esta violação exata pelo nome do índice.
		 * Renomear o índice sem tocar no código faria `ehViolacaoDeUnicidade` devolver `false`
		 * e o convite concorrente virar 500 — com este teste verde, se ele só exigisse "algum
		 * erro".
		 */
		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.CONVITE_EMAIL_PENDENTE_UNICO)).toBe(true)
	})

	/** Reconvidar quem já entrou e saiu precisa funcionar — daí o índice ser parcial. */
	it('aceita convidar de novo quem já aceitou um convite antes', async () => {
		await db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br', new Date()))

		const { error } = await tryCatchAsync(() =>
			db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br')),
		)

		expect(error).toBeNull()
	})

	describe('dados do corretor (0051)', () => {
		const recusa = async (valores: Partial<ReturnType<typeof pendente>> & Record<string, unknown>) => {
			const { error } = await tryCatchAsync(() =>
				db.insert(convite).values({ ...pendente('fulano@dwimoveisjp.com.br'), ...valores }),
			)
			return (error as { cause?: { constraint?: string } } | null)?.cause?.constraint ?? null
		}

		it('aceita o convite de corretor com os três e o de antes sem nenhum', async () => {
			expect(await recusa({ ...DADOS_DE_CORRETOR })).toBeNull()
			expect(await recusa({ email: 'outro@dwimoveisjp.com.br' })).toBeNull()
		})

		it('recusa um sem os outros', async () => {
			expect(await recusa({ creci: '12345-F' })).toBe('convite_dados_do_corretor_juntos')
		})

		it('recusa WhatsApp e CPF com máscara', async () => {
			expect(await recusa({ ...DADOS_DE_CORRETOR, whatsapp: '83 9912447' })).toBe(
				'convite_whatsapp_so_digitos',
			)
			expect(await recusa({ ...DADOS_DE_CORRETOR, cpf: '529982247-2' })).toBe('convite_cpf_so_digitos')
		})

		it('recusa os dados num convite que não é de corretor', async () => {
			expect(await recusa({ ...DADOS_DE_CORRETOR, papel: 'CORRESPONDENTE' })).toBe(
				'convite_dados_so_do_corretor',
			)
		})

		it('no usuário, recusa um sem os outros', async () => {
			const id = randomUUID()
			await semearContaDeAcesso(id)
			const { error } = await tryCatchAsync(() =>
				db.insert(usuario).values({
					id,
					nome: 'Fulano',
					email: 'fulano2@dwimoveisjp.com.br',
					papel: 'CORRETOR',
					cpf: DADOS_DE_CORRETOR.cpf,
				}),
			)
			expect((error as { cause?: { constraint?: string } } | null)?.cause?.constraint).toBe(
				'usuario_creci_e_cpf_juntos',
			)
		})

		/** Task 92 (reunião de 08/10): todo papel tem WhatsApp; só o CRECI e o CPF andam juntos. */
		it('no usuário, aceita o WhatsApp sozinho, de qualquer papel', async () => {
			const id = randomUUID()
			await semearContaDeAcesso(id)
			const { error } = await tryCatchAsync(() =>
				db.insert(usuario).values({
					id,
					nome: 'Fulana',
					email: 'fulana3@dwimoveisjp.com.br',
					papel: 'CORRESPONDENTE',
					whatsapp: DADOS_DE_CORRETOR.whatsapp,
				}),
			)
			expect(error).toBeNull()
		})

		it('no usuário, recusa CRECI e CPF sem o WhatsApp', async () => {
			const id = randomUUID()
			await semearContaDeAcesso(id)
			const { error } = await tryCatchAsync(() =>
				db.insert(usuario).values({
					id,
					nome: 'Fulano',
					email: 'fulano4@dwimoveisjp.com.br',
					papel: 'CORRETOR',
					creci: DADOS_DE_CORRETOR.creci,
					cpf: DADOS_DE_CORRETOR.cpf,
				}),
			)
			expect((error as { cause?: { constraint?: string } } | null)?.cause?.constraint).toBe(
				'usuario_creci_e_cpf_juntos',
			)
		})
	})

	describe('pausa na distribuição de leads (21/12)', () => {
		const pausar = (ate: Date | null, por: string | null) =>
			tryCatchAsync(async () =>
				db
					.update(usuario)
					.set({ distribuicaoPausadaAte: ate, distribuicaoPausadaPor: por })
					.where(eq(usuario.id, CORRETOR_ID)),
			)
		const constraint = (error: unknown) =>
			(error as { cause?: { constraint?: string } } | null)?.cause?.constraint

		it('a hora e quem pausou andam juntos, e quem pausou é um dos três', async () => {
			expect(constraint((await pausar(new Date(), null)).error)).toBe('usuario_distribuicao_pausada')
			expect(constraint((await pausar(null, 'CORRETOR')).error)).toBe('usuario_distribuicao_pausada')
			expect(constraint((await pausar(new Date(), 'OUTRO')).error)).toBe('usuario_distribuicao_pausada')
			for (const por of ['CORRETOR', 'GERENTE', 'AUTOMATICA'])
				expect((await pausar(new Date(), por)).error).toBeNull()
		})
	})
})

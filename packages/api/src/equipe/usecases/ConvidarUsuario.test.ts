import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite, hashDeToken } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { ConvidarUsuario } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { EmailProvider, MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, eventosDe, semearCorretores, TABELAS, TestBed } from '@test/support'

const EMAIL = 'novato@dwimoveisjp.com.br'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'admin@dwimoveisjp.com.br', papel },
})

describe('ConvidarUsuario', () => {
	let testBed: TestBed
	let convidar: ConvidarUsuario
	let convites: ConviteRepository
	let usuarios: UsuarioRepository
	let email: MockEmailProvider

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		await semearCorretores()
		convidar = testBed.resolve(ConvidarUsuario)
		convites = testBed.resolve(ConviteRepository)
		usuarios = testBed.resolve(UsuarioRepository)
		email = testBed.resolve<MockEmailProvider>(EmailProvider)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('envia o convite por e-mail para o endereço convidado', async () => {
		const { token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.ADMIN_GERAL),
		)

		expect(email.enviados).toHaveLength(1)
		expect(email.enviados[0]?.para).toBe(EMAIL)
		expect(email.enviados[0]?.html).toContain(token)
	})

	it('o e-mail leva o link pronto para a tela de convite, com e-mail e nome na query', async () => {
		const { token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.ADMIN_GERAL),
		)

		const html = email.enviados[0]?.html ?? ''
		expect(html).toContain(`/dwhub/convite/${token}?`)
		expect(html).toContain(encodeURIComponent(EMAIL))
		expect(html).toContain('nome=Novato')
	})

	it('devolve o token uma vez, e guarda só o hash', async () => {
		const { token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.ADMIN_GERAL),
		)

		const guardado = await convites.findByTokenHash(hashDeToken(token))
		expect(guardado?.email).toBe(EMAIL)
		expect(guardado?.tokenHash).not.toBe(token)
	})

	it('deixa o evento com o papel convidado, sem o token', async () => {
		const { id, token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.ADMIN_GERAL),
		)

		const [evento] = await eventosDe('convidar_usuario')
		expect(evento).toMatchObject({
			entidade: 'convite',
			entidadeId: id,
			clienteId: null,
			dados: { papel: Papel.CORRETOR },
		})
		expect(JSON.stringify(evento)).not.toContain(token)
	})

	it('o convite nasce pendente e com prazo no futuro', async () => {
		const { expiraEm } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRESPONDENTE },
			como(Papel.ADMIN_GERAL),
		)

		expect(expiraEm.getTime()).toBeGreaterThan(Date.now())
		expect((await convites.findPendentePorEmail(EMAIL))?.aceitoEm).toBeNull()
	})

	it('recusa convidar quem já tem convite pendente', async () => {
		await convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.ADMIN_GERAL))

		const { error } = await tryCatchAsync(() =>
			convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CONVIDADO')
	})

	it('recusa convidar quem já está na equipe', async () => {
		expect(await usuarios.findByEmail('corretor@dwimoveisjp.com.br')).not.toBeNull()

		const { error } = await tryCatchAsync(() =>
			convidar.execute(
				{ nome: 'Outro', email: 'corretor@dwimoveisjp.com.br', papel: Papel.CORRETOR },
				como(Papel.ADMIN_GERAL),
			),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
	})

	it('reconvidar quem já aceitou e saiu não é bloqueado pelo convite antigo', async () => {
		const { convite } = Convite.create({
			nome: 'Ex',
			email: EMAIL,
			papel: Papel.CORRETOR,
			criadoPor: CORRETOR_ID,
		})
		await convites.insert(convite)
		convite.aceitar()
		await convites.save(convite)

		const { token } = await convidar.execute(
			{ nome: 'Ex', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.ADMIN_GERAL),
		)

		expect(await convites.findByTokenHash(hashDeToken(token))).not.toBeNull()
	})

	it('só o administrador geral convida', async () => {
		for (const papel of [Papel.ADMIN_IMOVEIS, Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() =>
				convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(papel)),
			)

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('recusa convidar alguém como CLIENTE: o cliente não opera o Hub', async () => {
		const { error } = await tryCatchAsync(() =>
			convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CLIENTE }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as Error).name).toBe('ZodError')
	})
})

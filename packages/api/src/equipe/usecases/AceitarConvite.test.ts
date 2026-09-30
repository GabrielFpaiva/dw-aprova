import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { AceitarConvite } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, DADOS_DE_CORRETOR, dadosDeCorretor, TABELAS, TestBed } from '@test/support'

const EMAIL = 'novato@dwimoveisjp.com.br'
const SENHA = 'uma-senha-bem-comprida-1234'

/**
 * Modo `mock`: o `ContasDeAcesso` real criaria conta de verdade no Auth local, e `auth.users`
 * não é truncada entre testes — o segundo aceite do mesmo e-mail falharia por resíduo do
 * primeiro, e não pela regra sob teste.
 */
describe('AceitarConvite', () => {
	let testBed: TestBed
	let aceitar: AceitarConvite
	let convites: ConviteRepository
	let usuarios: UsuarioRepository

	const convidar = async (papel: Papel, validadeEmHoras?: number): Promise<string> => {
		const { convite, token } = Convite.create({
			nome: 'Novato',
			email: EMAIL,
			papel,
			criadoPor: CORRETOR_ID,
			validadeEmHoras,
			dadosDoCorretor: dadosDeCorretor(),
		})
		await convites.insert(convite)
		return token
	}

	beforeEach(async () => {
		testBed = await TestBed.create('mock', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		aceitar = testBed.resolve(AceitarConvite)
		convites = testBed.resolve(ConviteRepository)
		usuarios = testBed.resolve(UsuarioRepository)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria a pessoa com o papel do convite', async () => {
		const token = await convidar(Papel.CORRESPONDENTE)

		const { usuarioId, papel } = await aceitar.execute({ token, senha: SENHA })

		expect(papel).toBe(Papel.CORRESPONDENTE)
		expect((await usuarios.findById(usuarioId))?.email).toBe(EMAIL)
	})

	it('o corretor ganha código na criação', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

		expect((await usuarios.findById(usuarioId))?.codigoCorretor).not.toBeNull()
	})

	it('o corretor nasce com o CRECI, o WhatsApp e o CPF do convite', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

		expect((await usuarios.findById(usuarioId))?.dadosDoCorretor?.value).toEqual(DADOS_DE_CORRETOR)
	})

	/** O convite de corretor de antes da 0051 não tem os dados, e o aceite dele segue valendo. */
	it('o convite de corretor de antes, sem os dados, ainda se aceita', async () => {
		const { convite, token } = Convite.create({
			nome: 'Novato',
			email: EMAIL,
			papel: Papel.CORRETOR,
			criadoPor: CORRETOR_ID,
			dadosDoCorretor: dadosDeCorretor(),
		})
		await convites.insert(
			Convite.restore({
				id: convite.id.value,
				nome: convite.nome,
				email: convite.email,
				papel: convite.papel,
				tokenHash: convite.tokenHash,
				expiraEm: convite.expiraEm,
				aceitoEm: null,
				criadoPor: CORRETOR_ID,
			}),
		)

		const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

		expect((await usuarios.findById(usuarioId))?.dadosDoCorretor).toBeNull()
	})

	it('aceitar duas vezes falha na segunda', async () => {
		const token = await convidar(Papel.CORRETOR)
		await aceitar.execute({ token, senha: SENHA })

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA }))

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
	})

	it('token expirado falha com erro próprio', async () => {
		const token = await convidar(Papel.CORRETOR, -1)

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA }))

		expect((error as BaseError).code).toBe('CONVITE_EXPIRADO')
	})

	it('token que não existe não revela nada além de não existir', async () => {
		const { error } = await tryCatchAsync(() => aceitar.execute({ token: 'chute', senha: SENHA }))

		expect((error as BaseError).code).toBe('CONVITE_NAO_ENCONTRADO')
	})

	it('o convite é invalidado junto com o nascimento da pessoa', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

		expect(await convites.findPendentePorEmail(EMAIL)).toBeNull()
		expect(await usuarios.findById(usuarioId)).not.toBeNull()
	})

	it('é público: quem aceita ainda não tem conta para se autenticar', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA }, {}))

		expect(error).toBeNull()
	})

	it('recusa senha curta antes de criar conta nenhuma', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: '123' }))

		expect((error as Error).name).toBe('ZodError')
		expect(await convites.findPendentePorEmail(EMAIL)).not.toBeNull()
	})
})

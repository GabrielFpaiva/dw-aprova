import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { AceitarConvite, AceitarConviteInputSchema } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, DADOS_DE_CORRETOR, dadosDeCorretor, TABELAS, TestBed } from '@test/support'

const EMAIL = 'novato@dwimoveisjp.com.br'
const SENHA = 'uma-senha-bem-comprida-1234'
const WHATSAPP = '83988887777'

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

		const { usuarioId, papel } = await aceitar.execute({ token, senha: SENHA, whatsapp: WHATSAPP })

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

	/** Alterações de 06/10: o Gerente convida só com nome e e-mail, e o corretor traz os dados no aceite. */
	describe('convite de corretor sem os dados (o Gerente só informa nome e e-mail)', () => {
		const semDados = async (): Promise<string> => {
			const { convite, token } = Convite.create({
				nome: 'Novato',
				email: EMAIL,
				papel: Papel.CORRETOR,
				criadoPor: CORRETOR_ID,
			})
			await convites.insert(convite)
			return token
		}

		it('o corretor informa CRECI, WhatsApp e CPF ao aceitar, e nasce com eles', async () => {
			const token = await semDados()

			const { usuarioId } = await aceitar.execute({
				token,
				senha: SENHA,
				creci: ' creci-pb 12345-f ',
				whatsapp: '(83) 9 9912-4477',
				cpf: '529.982.247-25',
			})

			expect((await usuarios.findById(usuarioId))?.dadosDoCorretor?.value).toEqual({
				creci: 'CRECI-PB 12345-F',
				whatsapp: '83999124477',
				cpf: '52998224725',
			})
		})

		it('sem um dos três, recusa com DADOS_DO_CORRETOR_OBRIGATORIOS e o convite segue pendente', async () => {
			const token = await semDados()
			for (const falta of ['creci', 'whatsapp', 'cpf'] as const) {
				const { [falta]: _, ...parcial } = DADOS_DE_CORRETOR
				const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA, ...parcial }))

				expect((error as BaseError).code).toBe('DADOS_DO_CORRETOR_OBRIGATORIOS')
			}
			expect(await usuarios.findByEmail(EMAIL)).toBeNull()
			expect(await convites.findPendentePorEmail(EMAIL)).not.toBeNull()
		})

		it('o convite que já traz os dados (de antes) segue valendo sem pedir de novo', async () => {
			const token = await convidar(Papel.CORRETOR)

			const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

			expect((await usuarios.findById(usuarioId))?.dadosDoCorretor?.value).toEqual(DADOS_DE_CORRETOR)
		})

		/** Review da #204: o reenvio do convite de antes leva `papel` no link, e a tela pede os dados. */
		it('no convite que já traz os dados, vale o que o corretor informou ao aceitar', async () => {
			const token = await convidar(Papel.CORRETOR)
			const corrigidos = { creci: 'CRECI-PB 99999-F', whatsapp: '83988887777', cpf: '11144477735' }

			const { usuarioId } = await aceitar.execute({ token, senha: SENHA, ...corrigidos })

			expect((await usuarios.findById(usuarioId))?.dadosDoCorretor?.value).toEqual(corrigidos)
		})

		it('outros perfis não pedem nem guardam CRECI e CPF, só o WhatsApp', async () => {
			const token = await convidar(Papel.CORRESPONDENTE)

			const { usuarioId } = await aceitar.execute({ token, senha: SENHA, ...DADOS_DE_CORRETOR })

			const criado = await usuarios.findById(usuarioId)
			expect(criado?.dadosDoCorretor).toBeNull()
			expect(criado?.whatsapp).toBe(DADOS_DE_CORRETOR.whatsapp)
		})
	})

	/** Task 92 (reunião de 08/10): todo papel tem WhatsApp, e é no aceite que a pessoa o informa. */
	describe('WhatsApp de todo papel', () => {
		for (const papel of [Papel.CORRESPONDENTE, Papel.GERENTE, Papel.FINANCEIRO]) {
			it(`${papel} nasce com o WhatsApp que informou`, async () => {
				const token = await convidar(papel)

				const { usuarioId } = await aceitar.execute({ token, senha: SENHA, whatsapp: '(83) 9 8888-7777' })

				expect((await usuarios.findById(usuarioId))?.whatsapp).toBe(WHATSAPP)
			})
		}

		/**
		 * Task 40: o bcrypt do Auth conta bytes e para em 72, e o `max(72)` do Zod conta unidades UTF-16. Uma
		 * senha de 72 caracteres com acento ou emoji passava aqui e tinha mais de 72 bytes.
		 */
		it('a senha cabe em 72 bytes: acento e emoji contam mais de um', () => {
			const passa = (senha: string) => AceitarConviteInputSchema.safeParse({ token: 't', senha }).success
			expect(passa('a'.repeat(72))).toBe(true)
			expect(passa('a'.repeat(12))).toBe(true)
			expect(passa(`${'a'.repeat(71)}ç`)).toBe(false) // 72 caracteres, 73 bytes
			expect(passa('🔑'.repeat(36))).toBe(false) // 72 unidades UTF-16, 144 bytes
			expect(passa('a'.repeat(73))).toBe(false)
			expect(passa('a'.repeat(11))).toBe(false)
		})

		it('a senha longa em bytes é recusada antes de criar a conta, e o convite segue valendo', async () => {
			const token = await convidar(Papel.GERENTE)

			const { error } = await tryCatchAsync(() =>
				aceitar.execute({ token, senha: `${'a'.repeat(71)}ç`, whatsapp: WHATSAPP }),
			)

			expect(error).toBeDefined()
			expect(await usuarios.findByEmail(EMAIL)).toBeNull()
			expect(await convites.findPendentePorEmail(EMAIL)).not.toBeNull()
		})

		it('sem o WhatsApp, recusa com WHATSAPP_OBRIGATORIO antes de criar a conta', async () => {
			const token = await convidar(Papel.GERENTE)

			const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA }))

			expect((error as BaseError).code).toBe('WHATSAPP_OBRIGATORIO')
			expect(await usuarios.findByEmail(EMAIL)).toBeNull()
			expect(await convites.findPendentePorEmail(EMAIL)).not.toBeNull()
		})

		/**
		 * Review da #221 (Codex, P2): o link antigo de corretor, sem `papel`, abre a tela sem CRECI e CPF e manda
		 * só o WhatsApp. Com os dados guardados no convite (de antes de 06/10), o número guardado vencia o que a
		 * pessoa acabou de digitar, calado.
		 */
		it('no convite de corretor que já traz os dados, vale o WhatsApp digitado no aceite', async () => {
			const token = await convidar(Papel.CORRETOR)

			const { usuarioId } = await aceitar.execute({ token, senha: SENHA, whatsapp: '(83) 9 8888-7777' })

			const criado = await usuarios.findById(usuarioId)
			expect(criado?.whatsapp).toBe(WHATSAPP)
			expect(criado?.dadosDoCorretor?.value).toEqual({ ...DADOS_DE_CORRETOR, whatsapp: WHATSAPP })
		})

		it('o corretor nasce com o WhatsApp dos dados dele', async () => {
			const token = await convidar(Papel.CORRETOR)

			const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

			expect((await usuarios.findById(usuarioId))?.whatsapp).toBe(DADOS_DE_CORRETOR.whatsapp)
		})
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

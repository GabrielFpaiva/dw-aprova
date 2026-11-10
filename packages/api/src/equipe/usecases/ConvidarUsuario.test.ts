import { afterAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { Convite, hashDeToken } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { ConvidarUsuario, linkDoConvite } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, dadosDeCorretor, eventosDe, semearCorretores, TABELAS, TestBed } from '@test/support'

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
			como(Papel.GERENTE),
		)

		expect(email.enviados).toHaveLength(1)
		expect(email.enviados[0]?.para).toBe(EMAIL)
		expect(email.enviados[0]?.html).toContain(token)
	})

	/**
	 * Anexo B, P2 do N6: o e-mail sai depois do commit. Falhando, o convite fica gravado e a resposta traz o
	 * link (08/10): com o Resend em modo de teste em produção, o link copiado era a única saída do Gerente.
	 */
	it('se o e-mail falha, o convite fica gravado e o link volta para copiar', async () => {
		email.enviar = async () => {
			throw new Error('provedor fora do ar')
		}
		const { token, link, emailEnviado } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.GERENTE),
		)
		expect(emailEnviado).toBe(false)
		expect(link).toContain(`/dwhub/convite/${token}?`)
		expect(await convites.findPendentePorEmail(EMAIL)).not.toBeNull()
	})

	/** Task 49: o erro do provedor pode citar o convidado, e o log do Render não leva o e-mail dele. */
	it('o log do e-mail que não saiu não leva o endereço do convidado', async () => {
		email.enviar = async envio => {
			throw new Error('fetch failed', { cause: new Error(`Invalid \`to\` field: ${envio.para}`) })
		}
		const logs: string[] = []
		const espiao = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
			logs.push(args.map(a => (typeof a === 'string' ? a : Bun.inspect(a))).join(' '))
		})
		try {
			await convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.GERENTE))
		} finally {
			espiao.mockRestore()
		}

		expect(logs.join('\n')).toContain('e-mail do convite não saiu')
		expect(logs.join('\n')).toContain('Invalid `to` field')
		expect(logs.join('\n')).not.toContain(EMAIL)
	})

	it('devolve o mesmo link que vai no e-mail', async () => {
		const { link, emailEnviado } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.GERENTE),
		)
		expect(emailEnviado).toBe(true)
		expect(email.enviados[0]?.html).toContain(`href="${link.replaceAll('&', '&amp;')}"`)
	})

	/**
	 * Task 69: com a fila e as telas do financeiro no Hub, o papel entra no convite (decisão 10: "não
	 * aparece no convite ainda", até ter tela). Sem CRECI, WhatsApp nem CPF, que são só do corretor.
	 */
	it('convida para financeiro, sem os dados do corretor', async () => {
		await convidar.execute({ nome: 'Fernanda', email: EMAIL, papel: Papel.FINANCEIRO }, como(Papel.GERENTE))

		expect((await convites.findPendentePorEmail(EMAIL))?.papel).toBe(Papel.FINANCEIRO)
		expect(email.enviados).toHaveLength(1)
		expect((await eventosDe('convidar_usuario'))[0]?.dados).toEqual({ papel: Papel.FINANCEIRO })
	})

	it('cliente segue fora do convite', async () => {
		const { error } = await tryCatchAsync(() =>
			convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CLIENTE as never }, como(Papel.GERENTE)),
		)
		expect(error).toBeDefined()
		expect(await convites.findPendentePorEmail(EMAIL)).toBeNull()
	})

	it('o e-mail leva o link pronto para a tela de convite, com e-mail e nome na query', async () => {
		const { token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.GERENTE),
		)

		const html = email.enviados[0]?.html ?? ''
		expect(html).toContain(`/dwhub/convite/${token}?`)
		expect(html).toContain(encodeURIComponent(EMAIL))
		expect(html).toContain('nome=Novato')
	})

	it('devolve o token uma vez, e guarda só o hash', async () => {
		const { token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.GERENTE),
		)

		const guardado = await convites.findByTokenHash(hashDeToken(token))
		expect(guardado?.email).toBe(EMAIL)
		expect(guardado?.tokenHash).not.toBe(token)
	})

	it('deixa o evento com o papel convidado, sem o token', async () => {
		const { id, token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.GERENTE),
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

	/** Alterações de 06/10: o Gerente informa só nome e e-mail; CRECI, WhatsApp e CPF são do corretor, no aceite. */
	it('convida corretor só com nome e e-mail, sem guardar dados dele', async () => {
		await convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.GERENTE))

		expect((await convites.findPendentePorEmail(EMAIL))?.dadosDoCorretor).toBeNull()
		expect(email.enviados).toHaveLength(1)
	})

	/** A tela do convite pede CRECI, WhatsApp e CPF só ao corretor, e quem diz o perfil é o link do e-mail. */
	it('o link do e-mail leva o perfil, para a tela do aceite saber o que pedir', async () => {
		await convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.GERENTE))

		expect(email.enviados[0]?.html).toContain('papel=CORRETOR')
	})

	it('o convite nasce pendente e com prazo no futuro', async () => {
		const { expiraEm } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRESPONDENTE },
			como(Papel.GERENTE),
		)

		expect(expiraEm.getTime()).toBeGreaterThan(Date.now())
		expect((await convites.findPendentePorEmail(EMAIL))?.aceitoEm).toBeNull()
	})

	it('recusa convidar quem já tem convite pendente', async () => {
		await convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.GERENTE))

		const { error } = await tryCatchAsync(() =>
			convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CONVIDADO')
	})

	it('recusa convidar quem já está na equipe', async () => {
		expect(await usuarios.findByEmail('corretor@dwimoveisjp.com.br')).not.toBeNull()

		const { error } = await tryCatchAsync(() =>
			convidar.execute(
				{ nome: 'Outro', email: 'corretor@dwimoveisjp.com.br', papel: Papel.CORRETOR },
				como(Papel.GERENTE),
			),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
	})

	/**
	 * Anexo B, P2 do N6: convidar o e-mail de alguém desativado dizia "já é de alguém da equipe", e o
	 * Gerente não achava a pessoa entre os ativos. A recusa leva se a conta está ativa, para a tela
	 * mandar reativar em vez de convidar.
	 */
	it('a recusa diz se a conta de quem já está na equipe está desativada', async () => {
		const existente = await usuarios.findByEmail('corretor@dwimoveisjp.com.br')
		if (!existente) throw new Error('semente sem o corretor')
		const convidarDeNovo = () =>
			tryCatchAsync(() =>
				convidar.execute(
					{
						nome: 'Outro',
						email: 'corretor@dwimoveisjp.com.br',
						papel: Papel.CORRETOR,
					},
					como(Papel.GERENTE),
				),
			)

		expect(((await convidarDeNovo()).error as BaseError).publicDetails).toEqual({ ativo: 'true' })
		existente.desativar()
		await usuarios.save(existente)
		const { error } = await convidarDeNovo()
		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
		expect((error as BaseError).publicDetails).toEqual({ ativo: 'false' })
	})

	it('reconvidar quem já aceitou e saiu não é bloqueado pelo convite antigo', async () => {
		const { convite } = Convite.create({
			nome: 'Ex',
			email: EMAIL,
			papel: Papel.CORRETOR,
			criadoPor: CORRETOR_ID,
			dadosDoCorretor: dadosDeCorretor(),
		})
		await convites.insert(convite)
		convite.aceitar()
		await convites.save(convite)

		const { token } = await convidar.execute(
			{ nome: 'Ex', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.GERENTE),
		)

		expect(await convites.findByTokenHash(hashDeToken(token))).not.toBeNull()
	})

	it('só o Gerente convida', async () => {
		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() =>
				convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(papel)),
			)

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('recusa convidar alguém como CLIENTE: o cliente não opera o Hub', async () => {
		const { error } = await tryCatchAsync(() =>
			convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CLIENTE }, como(Papel.GERENTE)),
		)

		expect((error as Error).name).toBe('ZodError')
	})
})

/** Task 102.1: o `HUB_URL` com `/dwhub` no fim deixava o link do convite em `/dwhub/dwhub/convite/…` (404). */
describe('linkDoConvite', () => {
	const hubUrl = process.env.HUB_URL
	afterAll(() => {
		if (hubUrl === undefined) delete process.env.HUB_URL
		else process.env.HUB_URL = hubUrl
	})

	it('não repete o /dwhub quando o HUB_URL já termina nele', () => {
		for (const valor of ['https://www.dwimoveisjp.com.br', 'https://www.dwimoveisjp.com.br/dwhub/']) {
			process.env.HUB_URL = valor
			expect(linkDoConvite('tok', EMAIL, 'Novato', Papel.CORRETOR)).toBe(
				'https://www.dwimoveisjp.com.br/dwhub/convite/tok?email=novato%40dwimoveisjp.com.br&nome=Novato&papel=CORRETOR',
			)
		}
	})
})

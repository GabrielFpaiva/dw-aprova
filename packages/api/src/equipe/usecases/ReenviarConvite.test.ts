import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite, hashDeToken } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository } from '@equipe/repositories'
import { ReenviarConvite } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, eventosDe, semearCorretores, TABELAS, TestBed } from '@test/support'

const EMAIL = 'novato@dwimoveisjp.com.br'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'admin@dwimoveisjp.com.br', papel },
})

describe('ReenviarConvite', () => {
	let testBed: TestBed
	let reenviar: ReenviarConvite
	let convites: ConviteRepository
	let email: MockEmailProvider

	const convidar = async (validadeEmHoras?: number) => {
		const emitido = Convite.create({
			nome: 'Novato',
			email: EMAIL,
			papel: Papel.CORRESPONDENTE,
			criadoPor: CORRETOR_ID,
			validadeEmHoras,
		})
		await convites.insert(emitido.convite)
		return emitido
	}

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		await semearCorretores()
		reenviar = testBed.resolve(ReenviarConvite)
		convites = testBed.resolve(ConviteRepository)
		email = testBed.resolve<MockEmailProvider>(EmailProvider)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('manda de novo o e-mail, com o link do token novo', async () => {
		const { convite } = await convidar()

		const { token } = await reenviar.execute({ id: convite.id.value }, como(Papel.GERENTE))

		expect(email.enviados).toHaveLength(1)
		expect(email.enviados[0]?.para).toBe(EMAIL)
		expect(email.enviados[0]?.html).toContain(`/dwhub/convite/${token}?`)
		expect(email.enviados[0]?.html).toContain('nome=Novato')
	})

	it('o link antigo para de funcionar', async () => {
		const { convite, token: antigo } = await convidar()

		const { token } = await reenviar.execute({ id: convite.id.value }, como(Papel.GERENTE))

		expect(await convites.findByTokenHash(hashDeToken(antigo))).toBeNull()
		expect((await convites.findByTokenHash(hashDeToken(token)))?.id.value).toBe(convite.id.value)
	})

	it('o convite vencido volta a valer, na mesma vaga', async () => {
		const { convite } = await convidar(-1)

		const { id, expiraEm } = await reenviar.execute({ id: convite.id.value }, como(Papel.GERENTE))

		expect(id).toBe(convite.id.value)
		expect(expiraEm.getTime()).toBeGreaterThan(Date.now())
		expect((await convites.findPendentePorEmail(EMAIL))?.papel).toBe(Papel.CORRESPONDENTE)
	})

	it('deixa o evento, sem o token', async () => {
		const { convite } = await convidar()

		const { token } = await reenviar.execute({ id: convite.id.value }, como(Papel.GERENTE))

		const [evento] = await eventosDe('reenviar_convite')
		expect(evento).toMatchObject({ entidade: 'convite', entidadeId: convite.id.value, clienteId: null })
		expect(JSON.stringify(evento)).not.toContain(token)
	})

	/**
	 * 08/10: o link novo volta na resposta para o Gerente copiar, então a falha do e-mail já não desfaz a
	 * troca. Antes, com o Resend em modo de teste, o reenvio falhava sempre e o convite ficava sem link.
	 */
	it('se o e-mail falha, a troca vale e o link novo volta para copiar', async () => {
		const { convite, token: antigo } = await convidar()
		email.enviar = async () => {
			throw new Error('provedor fora do ar')
		}

		const { token, link, emailEnviado } = await reenviar.execute(
			{ id: convite.id.value },
			como(Papel.GERENTE),
		)

		expect(emailEnviado).toBe(false)
		expect(link).toContain(`/dwhub/convite/${token}?`)
		expect(await convites.findByTokenHash(hashDeToken(antigo))).toBeNull()
		expect((await convites.findByTokenHash(hashDeToken(token)))?.id.value).toBe(convite.id.value)
	})

	it('provedor que não responde estoura o limite, e o link novo volta mesmo assim', async () => {
		const { convite } = await convidar()
		reenviar.limiteDoEnvioMs = 50
		email.enviar = envio =>
			new Promise((_, rejeitar) =>
				envio.sinal?.addEventListener('abort', () => rejeitar(envio.sinal?.reason)),
			)

		const { link, emailEnviado } = await reenviar.execute({ id: convite.id.value }, como(Papel.GERENTE))

		expect(emailEnviado).toBe(false)
		expect(link).toContain('/dwhub/convite/')
	})

	it('com o e-mail saindo, devolve o mesmo link do e-mail', async () => {
		const { convite } = await convidar()

		const { link, emailEnviado } = await reenviar.execute({ id: convite.id.value }, como(Papel.GERENTE))

		expect(emailEnviado).toBe(true)
		expect(email.enviados[0]?.html).toContain(`href="${link.replaceAll('&', '&amp;')}"`)
	})

	it('recusa reenviar convite já aceito, e não manda e-mail', async () => {
		const { convite } = await convidar()
		convite.aceitar()
		await convites.save(convite)

		const { error } = await tryCatchAsync(() =>
			reenviar.execute({ id: convite.id.value }, como(Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
		expect(email.enviados).toHaveLength(0)
	})

	it('convite que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			reenviar.execute({ id: '00000000-0000-4000-8000-000000000000' }, como(Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('CONVITE_NAO_ENCONTRADO')
	})

	it('só o Gerente reenvia', async () => {
		const { convite } = await convidar()

		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() => reenviar.execute({ id: convite.id.value }, como(papel)))

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})
})

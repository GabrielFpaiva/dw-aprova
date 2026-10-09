import 'reflect-metadata'
import { afterAll, afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	empreendimento,
	eventoAuditoria,
	notificacao,
	preferenciaNotificacao,
	usuario,
} from '@shared/db/drizzle/schema'
import { EmailProvider, type EnvioDeEmail, MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearContaDeAcesso,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
	truncar,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { DespachoDeNotificacoes, definirDespacho } from './despacho'
import { emailDaNotificacao } from './email'

const Input = z.object({ falharDepois: z.boolean().default(false) })
const Output = z.object({ id: z.string() })

const SEGUNDO_ADMIN_ID = '6b1d3f28-9a4c-4e57-8b13-2d7f5a9c0e46'

const corretor: ExecutionContext = {
	usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR },
}

/**
 * Um usecase de teste com o `name` de `abrir_solicitacao`: grava uma linha de verdade (a ação) e
 * audita, o que faz a regra avisar os administradores. Prova o mecanismo sem montar negociação.
 */
class Abrir extends Handler<typeof Input, typeof Output> {
	readonly name = 'abrir_solicitacao'
	readonly auditoria = 'registra'
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const id = randomUUID()
			await tx.insert(empreendimento).values({
				id,
				nome: 'Residencial Teste',
				endereco: {
					logradouro: 'Rua A',
					numero: '1',
					bairro: 'B',
					cidade: 'João Pessoa',
					uf: 'PB',
					cep: '58000000',
				},
				descricao: 'd',
				caracteristicas: [],
				galeria: [],
			})
			await this.auditar(tx, ctx, {
				entidade: 'solicitacao',
				entidadeId: id,
				clienteId: CLIENTE_ID,
				dados: { tipo: 'CANCELAMENTO', estado: 'PENDENTE' },
			})
			if (input.falharDepois) throw new Error('falha depois de auditar')
			return { id }
		})
	}
}

/** Chama `Abrir` dentro da própria transação, como `PedirLiberacaoDeAcesso` chama `AbrirSolicitacao`. */
class Pedir extends Handler<typeof Input, typeof Output> {
	readonly name = 'pedir_liberacao_de_acesso'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, tx => new Abrir().execute({}, { ...ctx, tx }))
	}
}

/** O Resend que não responde: a promessa nunca se resolve. */
class EmailQueTrava extends EmailProvider {
	async enviar(_envio: EnvioDeEmail): Promise<void> {
		await new Promise(() => {})
	}
}

/** Conta quantos envios estão em voo ao mesmo tempo, para provar que saem em paralelo. */
class EmailQueDemora extends MockEmailProvider {
	emVoo = 0
	picoEmVoo = 0

	override async enviar(envio: EnvioDeEmail): Promise<void> {
		this.emVoo += 1
		this.picoEmVoo = Math.max(this.picoEmVoo, this.emVoo)
		await new Promise(resolve => setTimeout(resolve, 50))
		this.emVoo -= 1
		await super.enviar(envio)
	}
}

class EmailQueFalha extends EmailProvider {
	async enviar(_envio: EnvioDeEmail): Promise<void> {
		throw new Error('Resend fora do ar')
	}
}

function notificacoes() {
	return db.select().from(notificacao)
}

describe('notificação · e-mail depois do commit', () => {
	let email: MockEmailProvider

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await semearContaDeAcesso(SEGUNDO_ADMIN_ID)
		await semearCliente()
		await db.update(cliente).set({ nome: 'Thiago Souza' }).where(eq(cliente.id, CLIENTE_ID))
		email = new MockEmailProvider()
		definirDespacho(() => new DespachoDeNotificacoes(email))
	})

	afterEach(() => {
		definirDespacho(null)
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('envia ao destinatário e marca ENVIADO, sem dado do cliente no e-mail', async () => {
		await new Abrir().execute({}, corretor)

		expect(email.enviados).toHaveLength(1)
		expect(email.enviados[0]?.para).toBe('admin@dwimoveisjp.com.br')
		expect(email.enviados[0]?.assunto).toBe('DW Hub · Solicitação ao Gerente')
		expect(email.enviados[0]?.html).not.toContain('Thiago')

		const [linha] = await notificacoes()
		expect(linha?.destinatarioId).toBe(ADMIN_ID)
		expect(linha?.email).toBe('ENVIADO')
		expect(linha?.emailTentadoEm).toBeInstanceOf(Date)
	})

	/** Anexo B, item 7: o link ia a `/dwhub/notificacoes`, que dá 404. */
	it('o link leva à tela da entidade para o papel de quem recebe, ou ao início do Hub', async () => {
		await new Abrir().execute({}, corretor)
		const [doGerente] = await notificacoes()
		const negociacaoId = randomUUID()
		const [paraOCorretor] = await db
			.insert(notificacao)
			.values({
				id: randomUUID(),
				destinatarioId: CORRETOR_ID,
				tipo: 'PENDENCIA_DO_CORRESPONDENTE',
				titulo: 'Nova pendência',
				descricao: 'd',
				entidade: 'negociacao',
				entidadeId: negociacaoId,
				clienteId: CLIENTE_ID,
				eventoAuditoriaId: doGerente?.eventoAuditoriaId as string,
				email: 'PENDENTE',
			})
			.returning()

		await new DespachoDeNotificacoes(email).despachar([paraOCorretor?.id as string])

		const [solicitacao, pendencia] = email.enviados
		expect(solicitacao?.html).toMatch(/href="[^"]*\/dwhub"/)
		expect(pendencia?.html).toContain(`/dwhub/negociacoes/${negociacaoId}"`)
		for (const envio of email.enviados) expect(envio.html).not.toContain('/dwhub/notificacoes')
	})

	it('a preferência desligada bloqueia o e-mail, e a notificação fica no Hub', async () => {
		await db
			.insert(preferenciaNotificacao)
			.values({ usuarioId: ADMIN_ID, tiposSemEmail: ['SOLICITACAO_ADMINISTRATIVA'] })

		await new Abrir().execute({}, corretor)

		expect(email.enviados).toEqual([])
		const [linha] = await notificacoes()
		expect(linha?.email).toBe('DESLIGADO')
	})

	it('falha no envio do e-mail não desfaz a ação', async () => {
		definirDespacho(() => new DespachoDeNotificacoes(new EmailQueFalha()))

		const { id } = await new Abrir().execute({}, corretor)

		expect(await db.select().from(empreendimento).where(eq(empreendimento.id, id))).toHaveLength(1)
		expect(await db.select().from(eventoAuditoria).where(eq(eventoAuditoria.entidadeId, id))).toHaveLength(1)
		const [linha] = await notificacoes()
		expect(linha?.email).toBe('FALHOU')
		expect(linha?.emailTentadoEm).toBeInstanceOf(Date)
	})

	it('e-mail que não responde vira FALHOU no limite de tempo, e a ação responde', async () => {
		const despacho = new DespachoDeNotificacoes(new EmailQueTrava())
		despacho.limiteDoEnvioMs = 50
		definirDespacho(() => despacho)

		await new Abrir().execute({}, corretor)

		const [linha] = await notificacoes()
		expect(linha?.email).toBe('FALHOU')
	})

	it('vários destinatários recebem em paralelo, não um depois do outro', async () => {
		await db.insert(usuario).values({
			id: SEGUNDO_ADMIN_ID,
			nome: 'Segunda Admin',
			email: 'admin2@dwimoveisjp.com.br',
			papel: Papel.GERENTE,
		})
		const lento = new EmailQueDemora()
		definirDespacho(() => new DespachoDeNotificacoes(lento))

		await new Abrir().execute({}, corretor)

		expect(lento.enviados).toHaveLength(2)
		expect(lento.picoEmVoo).toBe(2)
	})

	it('despacho que não consegue nascer (Resend sem chave) não derruba a ação', async () => {
		definirDespacho(() => {
			throw new Error('Defina RESEND_API_KEY e RESEND_FROM_EMAIL para enviar e-mail')
		})

		const { id } = await new Abrir().execute({}, corretor)

		expect(id).toBeString()
		const [linha] = await notificacoes()
		expect(linha?.email).toBe('PENDENTE')
	})

	it('ação desfeita não manda e-mail nem deixa notificação', async () => {
		const { error } = await tryCatchAsync(() => new Abrir().execute({ falharDepois: true }, corretor))

		expect(error).toBeInstanceOf(Error)
		expect(email.enviados).toEqual([])
		expect(await notificacoes()).toEqual([])
	})

	it('usecase aninhado na transação de outro: só o de fora despacha, uma vez', async () => {
		await new Pedir().execute({}, corretor)

		expect(email.enviados).toHaveLength(1)
		const [linha] = await notificacoes()
		expect(linha?.email).toBe('ENVIADO')
	})

	it('sem despacho definido, a notificação espera PENDENTE', async () => {
		definirDespacho(null)

		await new Abrir().execute({}, corretor)

		const [linha] = await notificacoes()
		expect(linha?.email).toBe('PENDENTE')
	})

	it('o TestBed com o registry compartilhado define o despacho do próprio container', async () => {
		const bed = await TestBed.create('mock', { registries: [SHARED_REGISTRY] })

		await new Abrir().execute({}, corretor)

		expect(bed.resolve<MockEmailProvider>(EmailProvider).enviados).toHaveLength(1)
		await bed.destroy()
	})
})

/**
 * O Resend recusa citando o destinatário: o `ResendEmailProvider` põe a mensagem dele no `details` do
 * `BaseError`, e um erro de rede pode trazê-lo na causa. Este provedor faz os dois.
 */
class EmailQueRecusaODestinatario extends EmailProvider {
	async enviar(envio: EnvioDeEmail): Promise<void> {
		throw new BaseError('FALHA_NO_ENVIO', { message: `Invalid \`to\` field: ${envio.para}` })
	}
}

class EmailQueCaiComODestinatarioNaCausa extends EmailProvider {
	async enviar(envio: EnvioDeEmail): Promise<void> {
		throw new Error('fetch failed', { cause: new Error(`connect ECONNRESET para ${envio.para}`) })
	}
}

/** Task 49: o log da falha do e-mail não leva o e-mail de quem recebe. */
describe('notificação · log da falha sem dado pessoal', () => {
	let logs: unknown[][]
	let espiao: ReturnType<typeof spyOn>
	// como o `console.error` imprime: o objeto inteiro, com a causa do erro
	const texto = () =>
		logs.map(args => args.map(a => (typeof a === 'string' ? a : Bun.inspect(a))).join(' ')).join('\n')

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await semearCliente()
		logs = []
		espiao = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
			logs.push(args)
		})
	})

	afterEach(() => {
		espiao.mockRestore()
		definirDespacho(null)
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	for (const [caso, provedor] of [
		['recusa que cita o destinatário', () => new EmailQueRecusaODestinatario()],
		['causa que cita o destinatário', () => new EmailQueCaiComODestinatarioNaCausa()],
	] as const)
		it(`envio que falha (${caso}): o log diz a notificação e o erro, sem o e-mail`, async () => {
			definirDespacho(() => new DespachoDeNotificacoes(provedor()))

			await new Abrir().execute({}, corretor)

			const [linha] = await notificacoes()
			expect(linha?.email).toBe('FALHOU')
			expect(texto()).toContain('notificacao: falha no envio do e-mail')
			expect(texto()).toContain(linha?.id as string)
			expect(texto()).not.toContain('admin@dwimoveisjp.com.br')
		})

	it('o resumo diário que falha diz a quem pelo id, não pelo e-mail', async () => {
		await new Abrir().execute({}, corretor)
		await db.update(notificacao).set({ email: 'AGUARDANDO_RESUMO' })

		const enviados = await new DespachoDeNotificacoes(new EmailQueRecusaODestinatario()).enviarResumoDiario()

		expect(enviados).toBe(0)
		expect(texto()).toContain('notificacao: falha no resumo diário')
		expect(texto()).toContain(ADMIN_ID)
		expect(texto()).toContain('FALHA_NO_ENVIO')
		expect(texto()).not.toContain('admin@dwimoveisjp.com.br')
	})
})

describe('emailDaNotificacao', () => {
	it('escapa o HTML do título', () => {
		const envio = emailDaNotificacao('admin@dw.com', '<script>alert(1)</script>')
		expect(envio.html).not.toContain('<script>')
		expect(envio.html).toContain('&lt;script&gt;')
	})
})

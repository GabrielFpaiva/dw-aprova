import 'reflect-metadata'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	empreendimento,
	eventoAuditoria,
	notificacao,
	preferenciaNotificacao,
} from '@shared/db/drizzle/schema'
import { EmailProvider, type EnvioDeEmail, MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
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
		await semearCliente()
		await db.update(cliente).set({ nome: 'Thiago Souza' }).where(eq(cliente.id, CLIENTE_ID))
		email = new MockEmailProvider()
		definirDespacho(new DespachoDeNotificacoes(email))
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
		expect(email.enviados[0]?.assunto).toBe('DW Aprova · Solicitação administrativa')
		expect(email.enviados[0]?.html).not.toContain('Thiago')

		const [linha] = await notificacoes()
		expect(linha?.destinatarioId).toBe(ADMIN_ID)
		expect(linha?.email).toBe('ENVIADO')
		expect(linha?.emailTentadoEm).toBeInstanceOf(Date)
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
		definirDespacho(new DespachoDeNotificacoes(new EmailQueFalha()))

		const { id } = await new Abrir().execute({}, corretor)

		expect(await db.select().from(empreendimento).where(eq(empreendimento.id, id))).toHaveLength(1)
		expect(await db.select().from(eventoAuditoria).where(eq(eventoAuditoria.entidadeId, id))).toHaveLength(1)
		const [linha] = await notificacoes()
		expect(linha?.email).toBe('FALHOU')
		expect(linha?.emailTentadoEm).toBeInstanceOf(Date)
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

describe('emailDaNotificacao', () => {
	it('escapa o HTML do título', () => {
		const envio = emailDaNotificacao('admin@dw.com', '<script>alert(1)</script>')
		expect(envio.html).not.toContain('<script>')
		expect(envio.html).toContain('&lt;script&gt;')
	})
})

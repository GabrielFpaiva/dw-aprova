import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { empreendimento, eventoAuditoria } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, CORRETOR_ID, semearCorretores, TABELAS, truncar } from '@test/support'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { ExecutionContext } from './ExecutionContext'
import { Handler } from './Handler'

const Input = z.object({ falharDepois: z.boolean().default(false), auditar: z.boolean().default(true) })
const Output = z.object({ id: z.string() })

/**
 * Grava uma linha de verdade na transação — é o que prova, no rollback, que a ação e o evento
 * andam juntos. `empreendimento` porque não depende de nenhuma outra tabela.
 */
async function gravarAcao(ctx: ExecutionContext): Promise<string> {
	const id = randomUUID()
	await (ctx.tx ?? db).insert(empreendimento).values({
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
	return id
}

class Liberar extends Handler<typeof Input, typeof Output> {
	readonly name = 'liberar_continuacao'
	readonly auditoria = 'registra'
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const id = await gravarAcao({ ...ctx, tx })
			if (input.auditar) {
				await this.auditar(tx, ctx, {
					entidade: 'lead',
					entidadeId: id,
					clienteId: CLIENTE_ID,
					dados: { motivo: 'quitou' },
				})
			}
			if (input.falharDepois) throw new Error('falha depois de auditar')
			return { id }
		})
	}
}

class IniciarPublico extends Handler<typeof Input, typeof Output> {
	readonly name = 'iniciar_jornada'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const id = await gravarAcao({ ...ctx, tx })
			await this.auditar(tx, ctx, { entidade: 'jornada', entidadeId: id, clienteId: CLIENTE_ID, dados: {} })
			return { id }
		})
	}
}

/** Chama outro usecase auditado dentro da própria transação, repassada no `ctx`, e só depois audita a si. */
class Encadeia extends Handler<typeof Input, typeof Output> {
	readonly name = 'iniciar_jornada'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const interno = await new Liberar().execute({}, { ...ctx, tx, usuario: corretor })
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: interno.id,
				clienteId: CLIENTE_ID,
				dados: {},
			})
			if (input.falharDepois) throw new Error('falha no externo')
			return interno
		})
	}
}

class Leitura extends Handler<typeof Input, typeof Output> {
	readonly name = 'liberar_continuacao'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: randomUUID(),
				clienteId: null,
				dados: { motivo: 'x' },
			})
			return { id: 'x' }
		})
	}
}

const corretor: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}

const eventos = () => db.select().from(eventoAuditoria)
const acoes = () => db.select().from(empreendimento)

describe('Handler · auditoria', () => {
	beforeEach(async () => {
		await truncar([...TABELAS, 'empreendimento'])
		await semearCorretores()
	})

	afterAll(async () => {
		await truncar([...TABELAS, 'empreendimento'])
	})

	it('grava o evento com o autor da sessão, nome copiado da tabela de usuário', async () => {
		const { id } = await new Liberar().execute({}, { usuario: corretor })

		const [evento] = await eventos()
		expect(evento).toMatchObject({
			acao: 'liberar_continuacao',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorNome: 'Corretor de Teste',
			autorPapel: Papel.CORRETOR,
			entidade: 'lead',
			entidadeId: id,
			clienteId: CLIENTE_ID,
			dados: { motivo: 'quitou' },
		})
	})

	/**
	 * O alarme, não a garantia: a ação já foi gravada na transação curta do usecase, e não há
	 * como desfazê-la daqui. A garantia é o `auditoria` abstrato e o teste de cada usecase — ver
	 * o comentário do `execute`.
	 */
	it('acusa usecase que registra e não auditou', async () => {
		const { error } = await tryCatchAsync(() =>
			new Liberar().execute({ auditar: false }, { usuario: corretor }),
		)

		expect((error as BaseError).code).toBe('AUDITORIA_NAO_REGISTRADA')
		expect(await eventos()).toHaveLength(0)
	})

	it('não deixa nem ação nem evento quando o usecase falha depois de auditar', async () => {
		const { error } = await tryCatchAsync(() =>
			new Liberar().execute({ falharDepois: true }, { usuario: corretor }),
		)

		expect(error).toBeDefined()
		expect(await acoes()).toHaveLength(0)
		expect(await eventos()).toHaveLength(0)
	})

	it('atribui ao cliente o que ele faz pelo app, pelo token', async () => {
		await new IniciarPublico().execute({}, { clienteId: CLIENTE_ID })

		const [evento] = await eventos()
		expect(evento).toMatchObject({
			autorTipo: 'CLIENTE',
			autorId: CLIENTE_ID,
			autorNome: null,
			autorPapel: null,
		})
	})

	it('atribui ao cliente do evento o usecase público que roda antes de haver token', async () => {
		await new IniciarPublico().execute({})

		const [evento] = await eventos()
		expect(evento).toMatchObject({ autorTipo: 'CLIENTE', autorId: CLIENTE_ID })
	})

	it('usecase chamado dentro de outro grava na mesma transação, e cai junto', async () => {
		await new Encadeia().execute({})
		expect((await eventos()).map(e => e.acao).sort()).toEqual(['iniciar_jornada', 'liberar_continuacao'])

		await truncar([...TABELAS, 'empreendimento'])
		await semearCorretores()
		const { error } = await tryCatchAsync(() => new Encadeia().execute({ falharDepois: true }))
		expect(error).toBeDefined()
		expect(await acoes()).toHaveLength(0)
		expect(await eventos()).toHaveLength(0)
	})

	it('recusa auditar a partir de usecase de somente leitura', async () => {
		const { error } = await tryCatchAsync(() => new Leitura().execute({}))

		expect((error as BaseError).code).toBe('AUDITORIA_FORA_DE_ESCRITA')
	})

	it('confere o formato de dados da ação antes de gravar', async () => {
		class Errado extends Liberar {
			protected override async handle(_i: this['input'], ctx: ExecutionContext): Promise<this['output']> {
				return this.withTransaction(ctx, async tx => {
					const id = await gravarAcao({ ...ctx, tx })
					// Burla o tipo de propósito: o formato é conferido também em runtime.
					await this.auditar(tx, ctx, {
						entidade: 'lead',
						entidadeId: id,
						clienteId: null,
						dados: {} as { motivo: string },
					})
					return { id }
				})
			}
		}

		const { error } = await tryCatchAsync(() => new Errado().execute({}, { usuario: corretor }))

		expect(error).toBeDefined()
		expect(await eventos()).toHaveLength(0)
		expect(
			await db.select().from(empreendimento).where(eq(empreendimento.nome, 'Residencial Teste')),
		).toHaveLength(0)
	})
})

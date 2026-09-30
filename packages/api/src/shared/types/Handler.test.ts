import { describe, expect, it } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ZodError, z } from 'zod'
import type { ExecutionContext } from './ExecutionContext'
import { Handler } from './Handler'

const InputSchema = z.object({ valor: z.string() })
const OutputSchema = z.object({ eco: z.string(), executadoPor: z.string().nullable() })

class Restrito extends Handler<typeof InputSchema, typeof OutputSchema> {
	readonly name = 'restrito'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = InputSchema
	readonly outputSchema = OutputSchema
	override readonly papeis = [Papel.GERENTE] as const

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { eco: input.valor, executadoPor: ctx.usuario?.email ?? null }
	}
}

class QualquerAutenticado extends Handler<typeof InputSchema, typeof OutputSchema> {
	readonly name = 'qualquer_autenticado'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = InputSchema
	readonly outputSchema = OutputSchema

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { eco: input.valor, executadoPor: ctx.usuario?.email ?? null }
	}
}

class Publico extends Handler<typeof InputSchema, typeof OutputSchema> {
	readonly name = 'publico'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = InputSchema
	readonly outputSchema = OutputSchema
	override readonly publico = true

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return { eco: input.valor, executadoPor: ctx.usuario?.email ?? null }
	}
}

function usuario(papel: Papel): AuthenticatedUser {
	return {
		id: 'b1f0a5c2-9d3e-4a71-8c62-0f5e7d418a99',
		email: `${papel.toLowerCase()}@dwaprova.com.br`,
		papel,
	}
}

describe('Handler · autorização', () => {
	it('recusa quem não está autenticado', async () => {
		const { error } = await tryCatchAsync(() => new QualquerAutenticado().execute({ valor: 'oi' }))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('recusa papel fora da lista', async () => {
		const { error } = await tryCatchAsync(() =>
			new Restrito().execute({ valor: 'oi' }, { usuario: usuario(Papel.CORRETOR) }),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('aceita papel declarado', async () => {
		const out = await new Restrito().execute({ valor: 'oi' }, { usuario: usuario(Papel.GERENTE) })

		expect(out.eco).toBe('oi')
		expect(out.executadoPor).toBe('gerente@dwaprova.com.br')
	})

	it('aceita qualquer papel quando o usecase não declara lista', async () => {
		const out = await new QualquerAutenticado().execute(
			{ valor: 'oi' },
			{ usuario: usuario(Papel.CORRESPONDENTE) },
		)

		expect(out.executadoPor).toBe('correspondente@dwaprova.com.br')
	})

	it('deixa passar sem sessão o usecase marcado como público', async () => {
		const out = await new Publico().execute({ valor: 'oi' })

		expect(out.executadoPor).toBeNull()
	})

	it('autoriza antes de validar a entrada, para não revelar o formato a quem não pode chamar', async () => {
		const { error } = await tryCatchAsync(() => new Restrito().execute({ valor: 123 }))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})

class SaidaTorta extends Handler<typeof InputSchema, typeof OutputSchema> {
	readonly name = 'saida_torta'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = InputSchema
	readonly outputSchema = OutputSchema
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		return { eco: 42 } as unknown as this['output']
	}
}

describe('Handler · saída fora do schema', () => {
	it('é erro do servidor (SAIDA_INVALIDA), e não um ZodError que a rota leria como entrada inválida', async () => {
		const { error } = await tryCatchAsync(() => new SaidaTorta().execute({ valor: 'oi' }))

		expect(error).toBeInstanceOf(BaseError)
		expect(error).not.toBeInstanceOf(ZodError)
		expect((error as BaseError).code).toBe('SAIDA_INVALIDA')
		expect((error as BaseError).details).toEqual({ usecase: 'saida_torta' })
		expect((error as Error).cause).toBeInstanceOf(ZodError)
	})

	it('a entrada inválida continua sendo ZodError', async () => {
		const { error } = await tryCatchAsync(() => new SaidaTorta().execute({ valor: 1 }))

		expect(error).toBeInstanceOf(ZodError)
	})
})

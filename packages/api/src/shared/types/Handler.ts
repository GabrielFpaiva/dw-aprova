import type { AuthErrors } from '@shared/auth/AuthErrors'
import type { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import type { infer as Infer, ZodType } from 'zod'
import { BaseError } from './BaseError'
import type { ExecutionContext } from './ExecutionContext'
import type { Transaction } from './UnitOfWork'

export abstract class Handler<TInput extends ZodType, TOutput extends ZodType> {
	abstract readonly name: string
	abstract readonly inputSchema: TInput
	abstract readonly outputSchema: TOutput

	/**
	 * Quem pode executar. `undefined` exige apenas estar autenticado.
	 *
	 * A permissão fica aqui, e não na rota, porque o usecase também é chamado por job e
	 * por outro usecase — nesses caminhos não existe requisição HTTP para checar nada.
	 */
	readonly papeis?: readonly Papel[]

	/** Marca o usecase que roda sem sessão, como o onboarding antes de existir conta. */
	readonly publico: boolean = false

	declare readonly input: Infer<TInput>
	declare readonly output: Infer<TOutput>

	async execute(input: unknown, ctx: ExecutionContext = {}): Promise<Infer<TOutput>> {
		this.autorizar(ctx)
		const parsed = this.inputSchema.parse(input) as Infer<TInput>
		const result = await this.handle(parsed, ctx)
		return this.outputSchema.parse(result) as Infer<TOutput>
	}

	protected autorizar(ctx: ExecutionContext): void {
		if (this.publico) return

		if (!ctx.usuario) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO')
		}

		if (this.papeis && !this.papeis.includes(ctx.usuario.papel)) {
			throw new BaseError<AuthErrors>('NAO_AUTORIZADO', { papel: ctx.usuario.papel, usecase: this.name })
		}
	}

	protected abstract handle(input: Infer<TInput>, ctx: ExecutionContext): Promise<Infer<TOutput>>

	protected async withTransaction<T>(ctx: ExecutionContext, fn: (tx: Transaction) => Promise<T>): Promise<T> {
		if (ctx.tx) return fn(ctx.tx)
		return db.transaction(fn)
	}
}

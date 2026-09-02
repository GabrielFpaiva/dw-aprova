import { db } from '@shared/db/drizzle'
import type { infer as Infer, ZodType } from 'zod'
import type { Transaction } from './UnitOfWork'

export abstract class Handler<TInput extends ZodType, TOutput extends ZodType> {
	abstract readonly name: string
	abstract readonly inputSchema: TInput
	abstract readonly outputSchema: TOutput

	declare readonly input: Infer<TInput>
	declare readonly output: Infer<TOutput>

	async execute(input: unknown, tx?: Transaction): Promise<Infer<TOutput>> {
		const parsed = this.inputSchema.parse(input) as Infer<TInput>
		const result = await this.handle(parsed, tx)
		return this.outputSchema.parse(result) as Infer<TOutput>
	}

	protected abstract handle(input: Infer<TInput>, tx?: Transaction): Promise<Infer<TOutput>>

	protected async withTransaction<T>(
		tx: Transaction | undefined,
		fn: (tx: Transaction) => Promise<T>,
	): Promise<T> {
		if (tx) return fn(tx)
		return db.transaction(fn)
	}
}

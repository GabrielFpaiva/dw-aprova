import { BaseError } from '@shared/types/BaseError'
import type { infer as Infer, ZodType } from 'zod'

export abstract class BaseValueObject<TSchema extends ZodType> {
	readonly value: Infer<TSchema>

	protected constructor(input: unknown, schema: TSchema, errorCode: string) {
		const parsed = schema.safeParse(input)
		if (!parsed.success) {
			throw new BaseError(errorCode, parsed.error.issues)
		}
		this.value = parsed.data as Infer<TSchema>
	}

	equals(other: BaseValueObject<TSchema>): boolean {
		return this.value === other.value
	}

	toString(): string {
		return String(this.value)
	}
}

import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { BaseValueObject } from './BaseValueObject'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const IdSchema = z.string().refine(v => UUID.test(v))

export class Id extends BaseValueObject<typeof IdSchema> {
	constructor(value?: string) {
		super(value ?? randomUUID(), IdSchema, 'ID_INVALIDO')
	}
}

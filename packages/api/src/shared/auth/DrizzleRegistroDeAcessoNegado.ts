import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { acessoNegado } from '@shared/db/drizzle/schema'
import { injectable } from 'tsyringe-neo'
import { type AcessoNegado, RegistroDeAcessoNegado } from './RegistroDeAcessoNegado'

@injectable()
export class DrizzleRegistroDeAcessoNegado extends RegistroDeAcessoNegado {
	async registrar(input: AcessoNegado): Promise<void> {
		await db.insert(acessoNegado).values({
			id: randomUUID(),
			usuarioId: input.usuarioId,
			papel: input.papel,
			usecase: input.usecase,
		})
	}
}

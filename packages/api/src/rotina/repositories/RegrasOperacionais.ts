import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'

export interface Prazos {
	processoParadoDias: number
	clienteSemContatoDias: number
}

/** Os padrões da tela `G05` no pen, que valem enquanto ninguém salvou a tela. */
export const PRAZOS_PADRAO: Prazos = { processoParadoDias: 10, clienteSemContatoDias: 7 }

/** Os prazos da `G05`. A escrita (a tela) é de outra task; aqui só se lê. */
export abstract class RegrasOperacionais {
	abstract prazos(tx?: Transaction): Promise<Prazos>
}

@injectable()
export class DrizzleRegrasOperacionais extends RegrasOperacionais {
	async prazos(tx?: Transaction): Promise<Prazos> {
		const [linha] = await (tx ?? db)
			.select({
				processoParadoDias: regraOperacional.processoParadoDias,
				clienteSemContatoDias: regraOperacional.clienteSemContatoDias,
			})
			.from(regraOperacional)
		return linha ?? PRAZOS_PADRAO
	}
}

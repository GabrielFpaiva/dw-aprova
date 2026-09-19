import { db } from '@shared/db/drizzle'
import { simulacao as tabela } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { desc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { Simulacao } from '../entities'
import { SimulacaoRepository } from './SimulacaoRepository'
@injectable()
export class DrizzleSimulacaoRepository extends SimulacaoRepository {
	async anexar(s: Simulacao, tx?: Transaction) {
		await (tx ?? db).insert(tabela).values(s.toProps())
	}
	async listarDoProcesso(id: string, tx?: Transaction) {
		return (
			await (tx ?? db)
				.select()
				.from(tabela)
				.where(eq(tabela.processoId, id))
				.orderBy(desc(tabela.registradaEm), desc(tabela.id))
		).map(Simulacao.restore)
	}
	async vigenteDoProcesso(id: string, tx?: Transaction) {
		const [row] = await (tx ?? db)
			.select()
			.from(tabela)
			.where(eq(tabela.processoId, id))
			.orderBy(desc(tabela.registradaEm), desc(tabela.id))
			.limit(1)
		return row ? Simulacao.restore(row) : null
	}
}

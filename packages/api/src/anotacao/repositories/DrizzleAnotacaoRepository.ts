import { Anotacao } from '@anotacao/entities'
import { db } from '@shared/db/drizzle'
import { anotacaoDaNegociacao } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { asc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { AnotacaoRepository } from './AnotacaoRepository'

@injectable()
export class DrizzleAnotacaoRepository extends AnotacaoRepository {
	async save(anotacao: Anotacao, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(anotacaoDaNegociacao).values({
			id: anotacao.id.value,
			negociacaoId: anotacao.negociacaoId.value,
			texto: anotacao.texto,
			autorId: anotacao.autorId.value,
			autorPapel: anotacao.autorPapel,
			em: anotacao.em,
		})
	}

	async daNegociacao(negociacaoId: string, tx?: Transaction): Promise<Anotacao[]> {
		const linhas = await (tx ?? db)
			.select()
			.from(anotacaoDaNegociacao)
			.where(eq(anotacaoDaNegociacao.negociacaoId, negociacaoId))
			.orderBy(asc(anotacaoDaNegociacao.em), asc(anotacaoDaNegociacao.id))
		return linhas.map(linha => Anotacao.restore(linha))
	}
}

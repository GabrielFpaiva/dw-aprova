import { db } from '@shared/db/drizzle'
import { negociacao, usuario } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type DetalhesDaNegociacaoNoApp, LeituraDaNegociacaoNoApp } from './LeituraDaNegociacaoNoApp'

@injectable()
export class DrizzleLeituraDaNegociacaoNoApp extends LeituraDaNegociacaoNoApp {
	async detalhes(negociacaoId: string, tx?: Transaction): Promise<DetalhesDaNegociacaoNoApp | null> {
		const [linha] = await (tx ?? db)
			.select({
				atualizadaEm: negociacao.updatedAt,
				corretorNome: usuario.nome,
				corretorWhatsapp: usuario.whatsapp,
			})
			.from(negociacao)
			.innerJoin(usuario, eq(usuario.id, negociacao.corretorId))
			.where(eq(negociacao.id, negociacaoId))
			.limit(1)
		return linha ?? null
	}
}

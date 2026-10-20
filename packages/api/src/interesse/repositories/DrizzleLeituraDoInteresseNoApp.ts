import { ESTADOS_TERMINAIS } from '@interesse/enums'
import { db } from '@shared/db/drizzle'
import { empreendimento, interesse } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type InteresseNoApp, LeituraDoInteresseNoApp } from './LeituraDoInteresseNoApp'

const TERMINAIS = [...ESTADOS_TERMINAIS]

@injectable()
export class DrizzleLeituraDoInteresseNoApp extends LeituraDoInteresseNoApp {
	async ultimoAberto(clienteId: string, tx?: Transaction): Promise<InteresseNoApp | null> {
		const [linha] = await (tx ?? db)
			.select({
				empreendimentoId: empreendimento.id,
				empreendimentoNome: empreendimento.nome,
				endereco: empreendimento.endereco,
				enviadoEm: interesse.createdAt,
			})
			.from(interesse)
			.innerJoin(empreendimento, eq(empreendimento.id, interesse.empreendimentoId))
			.where(and(eq(interesse.clienteId, clienteId), notInArray(interesse.estado, TERMINAIS)))
			.orderBy(desc(interesse.createdAt), desc(interesse.id))
			.limit(1)
		if (!linha) return null
		return {
			empreendimentoId: linha.empreendimentoId,
			empreendimentoNome: linha.empreendimentoNome,
			bairro: linha.endereco.bairro,
			enviadoEm: linha.enviadoEm,
		}
	}
}

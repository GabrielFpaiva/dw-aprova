import { Financeiro } from '@financeiro/entities'
import type { EtapaFinanceiro, FormaDePagamento } from '@financeiro/enums'
import { db } from '@shared/db/drizzle'
import { financeiro as tabela } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { FinanceiroRepository } from './FinanceiroRepository'

/** A linha da tabela como entidade; as leituras do Hub (task 69) passam pelo mesmo `restore`. */
export const financeiroDaLinha = (linha: typeof tabela.$inferSelect): Financeiro =>
	Financeiro.restore({
		...linha,
		etapa: linha.etapa as EtapaFinanceiro,
		pagamentoForma: linha.pagamentoForma as FormaDePagamento | null,
	})

@injectable()
export class DrizzleFinanceiroRepository extends FinanceiroRepository {
	async daNegociacao(negociacaoId: string, tx?: Transaction): Promise<Financeiro | null> {
		const [linha] = await (tx ?? db)
			.select()
			.from(tabela)
			.where(eq(tabela.negociacaoId, negociacaoId))
			.limit(1)
		return linha ? financeiroDaLinha(linha) : null
	}

	async daNegociacaoTravado(negociacaoId: string, tx: Transaction): Promise<Financeiro | null> {
		const [linha] = await tx
			.select()
			.from(tabela)
			.where(eq(tabela.negociacaoId, negociacaoId))
			.limit(1)
			.for('update')
		return linha ? financeiroDaLinha(linha) : null
	}

	async salvar(financeiro: Financeiro, tx?: Transaction): Promise<void> {
		const { id, negociacaoId, processoId, criadoEm, ...mutaveis } = financeiro.toProps()
		await (tx ?? db)
			.insert(tabela)
			.values({ id, negociacaoId, processoId, criadoEm, ...mutaveis })
			.onConflictDoUpdate({ target: tabela.id, set: mutaveis })
	}
}

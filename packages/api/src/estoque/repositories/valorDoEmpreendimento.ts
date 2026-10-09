import { db } from '@shared/db/drizzle'
import { empreendimento } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'

/**
 * O valor do prédio na assinatura do contrato (task 93): o VGV da negociação sem unidade. Com a linha
 * travada, como a unidade era: uma edição de valor em voo termina antes, e o VGV é o que ela gravou. Lido
 * direto, como o percentual da `G05` (`comissaoPercentualVigente`), para não mudar o construtor de quem
 * assina. Nulo enquanto o Gerente não informar o valor.
 */
export async function valorDoEmpreendimentoTravado(id: string, tx: Transaction): Promise<string | null> {
	const [linha] = await (tx ?? db)
		.select({ valor: empreendimento.valor })
		.from(empreendimento)
		.where(eq(empreendimento.id, id))
		.for('update')
	return linha?.valor ?? null
}

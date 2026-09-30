import type { MetaDeVenda } from '@meta/entities'
import type { Mes } from '@meta/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class MetaDeVendaRepository {
	/**
	 * A meta do corretor no mês. `travar` (`for update`) serializa dois Gerentes mudando a mesma meta:
	 * o segundo lê o que o primeiro gravou, e a auditoria diz o "antes" certo.
	 */
	abstract doCorretorNoMes(
		corretorId: string,
		mes: Mes,
		tx?: Transaction,
		travar?: boolean,
	): Promise<MetaDeVenda | null>

	/**
	 * Grava a meta nova. `false` quando outra já existe para o mesmo corretor e mês (dois Gerentes
	 * definindo juntos a primeira): quem chama responde que alguém mudou antes.
	 */
	abstract inserir(meta: MetaDeVenda, tx?: Transaction): Promise<boolean>

	abstract atualizar(meta: MetaDeVenda, tx?: Transaction): Promise<void>

	abstract remover(meta: MetaDeVenda, tx?: Transaction): Promise<void>
}

import type { SessaoDoApp } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class SessaoRepository {
	abstract save(sessao: SessaoDoApp, tx?: Transaction): Promise<void>
	/** Trava a linha: duas renovações com o mesmo refresh ao mesmo tempo, a segunda vê a primeira. */
	abstract findByRefreshHashForUpdate(hash: string, tx: Transaction): Promise<SessaoDoApp | null>
	/** Trava a linha pelo id: a seguinte de uma sessão, na repetição tolerada do `RenovarSessao`. */
	abstract findByIdForUpdate(id: string, tx: Transaction): Promise<SessaoDoApp | null>
	/**
	 * Apaga as sessões do cliente que já venceram: cada renovação cria uma linha, e sem isto a tabela só cresce
	 * (review do Codex na #269). A substituída ainda vigente fica, porque é ela que acusa o reuso. Devolve quantas.
	 */
	abstract apagarVencidasDoCliente(clienteId: string, agora: Date, tx?: Transaction): Promise<number>
	/** Revoga todas as sessões vivas do cliente. Devolve quantas revogou. */
	abstract revogarDoCliente(clienteId: string, agora: Date, tx?: Transaction): Promise<number>
}

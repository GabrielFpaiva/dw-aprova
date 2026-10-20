import type { SessaoDeIdentidade } from '@identidade/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class SessaoDeIdentidadeRepository {
	abstract save(sessao: SessaoDeIdentidade, tx?: Transaction): Promise<void>
	/** Grava só a sessão que a Didit criou agora; a mesma sessão inacabada devolvida de novo não vira linha. */
	abstract insertIfNew(sessao: SessaoDeIdentidade, tx: Transaction): Promise<boolean>
	abstract findBySessaoDidit(sessaoDidit: string, tx?: Transaction): Promise<SessaoDeIdentidade | null>
	/** Serializa a aplicação da decisão: o webhook e a consulta do app podem chegar juntos (Review Focus 1). */
	findBySessaoDiditForUpdate(sessaoDidit: string, tx: Transaction): Promise<SessaoDeIdentidade | null> {
		return this.findBySessaoDidit(sessaoDidit, tx)
	}
	abstract findUltimaDoCliente(clienteId: string, tx?: Transaction): Promise<SessaoDeIdentidade | null>
	abstract countDoClienteDesde(clienteId: string, desde: Date, tx?: Transaction): Promise<number>
	abstract findPendentesDeApagar(limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]>
	abstract findSemDecisaoAntesDe(antes: Date, limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]>
}

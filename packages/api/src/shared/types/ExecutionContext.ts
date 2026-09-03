import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import type { Transaction } from './UnitOfWork'

/**
 * O que acompanha a chamada de um usecase, além da entrada dele.
 *
 * `usuario` é quem está executando: o Handler usa para autorizar e o domínio usa para
 * limitar escopo (o corretor só enxerga a própria carteira). `tx` permite encadear
 * usecases dentro da mesma transação.
 */
export interface ExecutionContext {
	readonly usuario?: AuthenticatedUser
	readonly tx?: Transaction
}

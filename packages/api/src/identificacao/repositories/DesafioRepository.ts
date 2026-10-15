import type { DesafioDeIdentificacao } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class DesafioRepository {
	abstract save(desafio: DesafioDeIdentificacao, tx?: Transaction): Promise<void>
	/** Trava a linha: duas verificações do mesmo desafio ao mesmo tempo contam as tentativas uma depois da outra. */
	abstract findByIdForUpdate(id: string, tx: Transaction): Promise<DesafioDeIdentificacao | null>
	/** Soma dos envios dos desafios deste CPF com o último envio desde `desde` (limite de 3 por hora). */
	abstract enviosDesde(cpfHash: string, desde: Date, tx?: Transaction): Promise<number>
}

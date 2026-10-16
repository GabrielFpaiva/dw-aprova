import type { DesafioDeIdentificacao } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class DesafioRepository {
	abstract save(desafio: DesafioDeIdentificacao, tx?: Transaction): Promise<void>
	/** Trava a linha: duas verificações do mesmo desafio ao mesmo tempo contam as tentativas uma depois da outra. */
	abstract findByIdForUpdate(id: string, tx: Transaction): Promise<DesafioDeIdentificacao | null>
	/** Quantos códigos saíram para este CPF desde `desde`, envio a envio (limite de 3 por hora). */
	abstract enviosDesde(cpfHash: string, desde: Date, tx?: Transaction): Promise<number>
	/** Guarda um envio do desafio, com a hora dele, para a contagem por hora. */
	abstract registrarEnvio(desafio: DesafioDeIdentificacao, em: Date, tx: Transaction): Promise<void>
	/**
	 * Serializa os envios do mesmo CPF até o commit: dois pedidos ao mesmo tempo, cada um no seu desafio, leriam a
	 * mesma contagem e passariam os dois do limite.
	 */
	abstract travarEnviosDoCpf(cpfHash: string, tx: Transaction): Promise<void>
}

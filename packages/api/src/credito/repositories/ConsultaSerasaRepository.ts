import type { ConsultaSerasa } from '@credito/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ConsultaSerasaRepository {
	/** A consulta respondida do CPF ainda dentro da janela, a mais nova. `FALHOU` nunca volta. */
	abstract findValida(cpf: string, agora: Date, tx?: Transaction): Promise<ConsultaSerasa | null>
	/**
	 * A `FALHOU` do CPF, se houver. No Drizzle trava a linha (`FOR UPDATE`): quem a lê vai gravar
	 * uma tentativa, e duas tentativas simultâneas não podem contar uma vez só.
	 */
	abstract findPendente(cpf: string, tx?: Transaction): Promise<ConsultaSerasa | null>
	/** As `FALHOU` abaixo do teto cuja última tentativa já passou do intervalo, mais antigas primeiro. */
	abstract pendentesVencidas(
		agora: Date,
		criterio: { teto: number; intervaloMs: number; limite: number },
		tx?: Transaction,
	): Promise<ConsultaSerasa[]>
	abstract save(consulta: ConsultaSerasa, tx?: Transaction): Promise<void>
}

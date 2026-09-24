import type { ConsultaSerasa } from '@credito/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ConsultaSerasaRepository {
	/** A consulta respondida do CPF ainda dentro da janela, a mais nova. `FALHOU` nunca volta. */
	abstract findValida(cpf: string, agora: Date, tx?: Transaction): Promise<ConsultaSerasa | null>
	/**
	 * A `FALHOU` do CPF, se houver. Com `tx`, trava a linha (`FOR UPDATE`); sem `tx` é leitura
	 * simples. Quem a lê para gravar uma tentativa passa `tx`: duas tentativas simultâneas não podem
	 * contar uma vez só.
	 */
	abstract findPendente(cpf: string, tx?: Transaction): Promise<ConsultaSerasa | null>
	/**
	 * As `FALHOU` abaixo do teto cuja última tentativa já passou do intervalo, mais antigas primeiro
	 * — e só de CPF com cliente em `CPF_INFORMADO`, que é quem ainda espera o resultado. O Mock não
	 * enxerga jornada e não aplica esse filtro; a rotina confere de novo antes de consultar.
	 */
	abstract pendentesVencidas(
		agora: Date,
		criterio: { teto: number; intervaloMs: number; limite: number },
		tx?: Transaction,
	): Promise<ConsultaSerasa[]>
	/**
	 * Serializa as decisões sobre um CPF até o commit de `tx`: quem chega depois espera aqui, e só lê
	 * depois que a outra transação gravou.
	 *
	 * `FOR UPDATE` não basta porque trava linha, e o caso perigoso é quando ainda não há linha: duas
	 * consultas simultâneas do mesmo CPF não achariam pendente nenhuma e abririam duas `FALHOU`, ou
	 * uma `FALHOU` ao lado da `LIBERADO` que a outra acabou de gravar.
	 */
	abstract travarCpf(cpf: string, tx: Transaction): Promise<void>
	abstract save(consulta: ConsultaSerasa, tx?: Transaction): Promise<void>
}

import type { Transaction } from '@shared/types/UnitOfWork'
import type { Lembrete, LembreteDevido } from '@visita/objects'

/**
 * A fila de avisos devidos de uma visita.
 *
 * Porta própria, e não um método de `VisitaRepository`, porque o consumidor dela é outro
 * contexto: a task de notificações lê esta fila sem precisar saber o que é uma visita.
 */
export abstract class LembreteRepository {
	abstract agendar(visitaId: string, lembretes: LembreteDevido[], tx?: Transaction): Promise<void>

	/**
	 * Marca `CANCELADO`, não apaga. A linha cancelada é o registro de que aquele aviso
	 * existiu e foi retirado — e apagar tiraria da task de notificações a chance de
	 * perceber que ela chegou tarde num aviso que já não vale.
	 */
	abstract cancelarPendentes(visitaId: string, tx?: Transaction): Promise<void>

	abstract pendentesDaVisita(visitaId: string, tx?: Transaction): Promise<Lembrete[]>

	/**
	 * Toma o aviso para si **antes** de qualquer envio: a linha vai a `ENVIANDO` numa única
	 * escrita condicional, e quem perder a corrida recebe `false` e não envia nada.
	 *
	 * Aceita duas origens: `PENDENTE`, o caso normal, e `ENVIANDO` cujo `reivindicado_em` é
	 * anterior a `limite` — a linha que ficou pelo caminho quando o processo que a tomou morreu
	 * antes de concluir. Sem esse segundo caso, uma queda entre reivindicar e enviar perderia o
	 * aviso para sempre, em silêncio.
	 *
	 * Por que reivindicar antes, e não marcar depois: push é efeito externo e não tem desfazer.
	 * Marcar no fim deixaria duas execuções sobrepostas mandarem a mesma mensagem, e deixaria um
	 * aviso de visita recém-cancelada sair antes de a escrita descobrir que a linha não era mais
	 * `PENDENTE`. A listagem é um retrato, não uma trava.
	 */
	abstract reivindicar(lembreteId: string, agora: Date, limite: Date, tx?: Transaction): Promise<boolean>

	/** Fecha como `ENVIADO` o aviso que esta execução tomou e entregou. */
	abstract concluir(lembreteId: string, quando: Date, tx?: Transaction): Promise<void>

	/**
	 * Devolve à fila o aviso reivindicado cujo envio falhou por motivo temporário.
	 *
	 * Só mexe em `ENVIANDO` — nunca ressuscita um `CANCELADO` nem reabre um `ENVIADO`.
	 */
	abstract devolverParaFila(lembreteId: string, tx?: Transaction): Promise<void>
}

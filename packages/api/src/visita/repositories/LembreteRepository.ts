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
	 * Três condições, todas na mesma escrita:
	 *
	 * - a linha está `PENDENTE`, o caso normal;
	 * - ou está `ENVIANDO` com `reivindicado_em` anterior a `limite` — a que ficou pelo caminho
	 *   quando o processo que a tomou morreu antes de concluir. Sem isso, uma queda entre
	 *   reivindicar e enviar perderia o aviso para sempre, em silêncio;
	 * - **e a visita ainda admite este aviso.** A listagem é um retrato: `RegistrarDesfecho` pode
	 *   ter encerrado a visita depois dela, e deixa o lembrete `PENDENTE` de propósito. Conferir
	 *   só o estado da linha mandaria "sua visita é amanhã" para quem já visitou.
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

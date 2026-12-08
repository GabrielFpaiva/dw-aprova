import type { Conversa } from '@atendimento/entities'
import type { Canal } from '@atendimento/enums'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface PassagemParaAEquipe {
	conversaId: string
	desde: Date
	motivo: string
}

export abstract class ConversaRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Conversa | null>
	abstract findByContato(canal: Canal, contato: string, tx?: Transaction): Promise<Conversa | null>

	/** Serializa as mensagens da mesma pessoa até o commit. */
	findByContatoForUpdate(canal: Canal, contato: string, tx: Transaction): Promise<Conversa | null> {
		return this.findByContato(canal, contato, tx)
	}

	abstract save(conversa: Conversa, tx?: Transaction): Promise<void>

	/**
	 * As passagens para a equipe desde `desde`, lidas do evento `responder` da auditoria (a rodada grava a hora e o motivo):
	 * o reenvio do e-mail ao subir a API (D-15). Sem migration: a auditoria já guarda o fato.
	 */
	abstract passagensDesde(desde: Date): Promise<PassagemParaAEquipe[]>

	/** Apaga de vez a conversa, com as mensagens. */
	abstract apagar(id: string, tx: Transaction): Promise<void>

	/**
	 * Apaga de vez as conversas do titular, com as mensagens, e devolve quantas: a eliminação pedida por ele (entrega 6). A
	 * ligação é o lead da conversa; quem conversou e não virou lead não é alcançado por aqui.
	 */
	abstract apagarDoTitular(
		titular: { clienteId: string } | { leadId: string },
		tx: Transaction,
	): Promise<number>

	/**
	 * Grava a conversa só se a pessoa ainda não tem uma no canal, e diz se gravou. Sem exceção na disputa, como o
	 * `iniciarSeAusente` da jornada: o `on conflict do nothing` não aborta a transação de quem chama.
	 */
	abstract abrirSeAusente(conversa: Conversa, tx: Transaction): Promise<boolean>
}

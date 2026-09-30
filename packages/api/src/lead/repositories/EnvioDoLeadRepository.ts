import type { EnvioDoLead } from '@lead/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

/** Os envios de lead ao corretor (task 63), uma linha por envio. */
export abstract class EnvioDoLeadRepository {
	abstract insert(envio: EnvioDoLead, tx?: Transaction): Promise<void>
	/** Grava a resposta (aceite ou recusa). O resto do envio não muda. */
	abstract save(envio: EnvioDoLead, tx?: Transaction): Promise<void>
	abstract findById(id: string, tx?: Transaction): Promise<EnvioDoLead | null>
	/**
	 * O envio travado (`FOR UPDATE`) até o commit, para quem vai respondê-lo: aceite e recusa do mesmo envio
	 * ao mesmo tempo se enfileiram, e o segundo vê a resposta do primeiro. O mock não tem trava.
	 */
	findByIdTravado(id: string, tx: Transaction): Promise<EnvioDoLead | null> {
		return this.findById(id, tx)
	}
	/**
	 * O envio mais recente do lead, ou `null`. É o que diz se há envio vivo: quem envia lê com a linha do
	 * lead travada, e dois envios do mesmo lead se enfileiram ali (`EnviarLead`).
	 */
	abstract ultimoDoLead(leadId: string, tx?: Transaction): Promise<EnvioDoLead | null>
}

import type { EnvioDoLead } from '@lead/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

/** Os envios de lead ao corretor (task 63), uma linha por envio. */
export abstract class EnvioDoLeadRepository {
	abstract insert(envio: EnvioDoLead, tx?: Transaction): Promise<void>
	/** Grava a resposta (aceite ou recusa) e o prazo, que só muda no envio que a distribuição encerra antes (`encerrarAntes`). */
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
	 * Os envios de um lead passam a outro: a fusão do lead da captura no lead do cliente (task 75). A ordem
	 * de nascimento vai junto, então "o último envio" do lead que ficou é o mais novo dos dois. Devolve
	 * quantos passaram.
	 */
	abstract passarAoLead(deLeadId: string, paraLeadId: string, tx?: Transaction): Promise<number>
	/**
	 * O envio mais recente do lead, ou `null`. É o que diz se há envio vivo: quem envia lê com a linha do
	 * lead travada, e dois envios do mesmo lead se enfileiram ali (`EnviarLead`).
	 */
	abstract ultimoDoLead(leadId: string, tx?: Transaction): Promise<EnvioDoLead | null>
	/**
	 * O envio da distribuição que a gerente tirou do corretor (decisão de 22/12, review da #439): ela mandou o lead à
	 * mão, ou moveu o lead pelo "Avançar para…" (`ForcarEtapa`), enquanto ele esperava o aceite. O prazo acaba na hora
	 * (`encerrarAntes`), e o evento dela guarda o envio em `dados.retirado`; o envio à mão depois dele, nascido até o fim
	 * do prazo, também o diz. Não conta como perdido na pausa automática, e o aceite atrasado diz o motivo
	 * (`ENVIO_RETIRADO`).
	 */
	abstract retiradoPelaGerente(envio: EnvioDoLead, tx?: Transaction): Promise<boolean>
}

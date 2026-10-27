import type { CarteiraDoCorretor } from '@equipe/repositories'
import type { Lead } from '@lead/entities'
import type { LeadRepository } from '@lead/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * Os efeitos do aceite de um envio (task 63), uma função só para o `AceitarLead` e a gerente que se envia o
 * lead (`EnviarLead`, task 118): com cliente, o cliente com o vivo dele (negociações ativas, interesses vivos,
 * visitas agendadas) passa ao novo responsável, como a transferência de carteira de um cliente só; no lead da
 * captura, o responsável é o do próprio lead. Devolve o responsável de antes, nulo quando não havia.
 *
 * Quem chama já travou o que precisa, na ordem do repositório: o cliente com `travarSemChave` antes do lead
 * (`AceitarLead.ts`), e o `clienteId` conferido com o lead travado.
 */
export async function assumirOLead(
	lead: Lead,
	clienteId: string | null,
	novoResponsavelId: string,
	carteira: CarteiraDoCorretor,
	leads: LeadRepository,
	tx: Transaction,
): Promise<{ deId: string | null }> {
	if (clienteId) return { deId: (await carteira.transferirCliente(clienteId, novoResponsavelId, tx)).deId }
	const deId = lead.responsavelId?.value ?? null
	lead.receberResponsavel(novoResponsavelId)
	await leads.gravarResponsavel(lead, tx)
	return { deId }
}

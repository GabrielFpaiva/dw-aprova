import { mascararTelefone } from './cadastroDeCliente'

/**
 * Um titular da busca do "Registrar pedido" (A15.1, `TitularesParaPedido` na API): o cliente, ou, desde a
 * task 75, o lead da página de captura sem cliente, que não tem CPF. A API de antes não manda `leadId` nem
 * `telefone`: o titular dela é sempre o cliente.
 */
export interface TitularLido {
	clienteId: string | null
	leadId?: string | null
	nome: string | null
	cpf: string | null
	telefone?: string | null
	ehLead: boolean
}

/** A chave da sugestão: o id do cliente, ou o do lead com prefixo (os dois são uuid e não colidem, mas assim se lê). */
export const chaveDoTitular = (t: TitularLido) => (t.clienteId ? t.clienteId : `lead:${t.leadId ?? ''}`)

/** "Ana Paula (lead) · CPF •••.982.•••-••"; o lead da captura é reconhecido pelo WhatsApp. */
export function rotuloDoTitular(t: TitularLido): string {
	const nome = t.nome ?? 'Sem nome'
	if (!t.clienteId && t.leadId) {
		const whatsapp = t.telefone ? ` · WhatsApp ${mascararTelefone(t.telefone)}` : ''
		return `${nome} (lead da página de contato, sem CPF)${whatsapp}`
	}
	return `${nome}${t.ehLead ? ' (lead)' : ''} · CPF ${t.cpf ?? '—'}`
}

/** O titular no corpo do `POST /titular/pedidos`: um dos dois. */
export const corpoDoTitular = (t: TitularLido): { clienteId: string } | { leadId: string } =>
	t.clienteId ? { clienteId: t.clienteId } : { leadId: t.leadId as string }

/** O titular na linha "Titular" da A16: cliente com CPF, ou o lead da captura com o WhatsApp. */
export function titularNaA16(t: {
	clienteId: string | null
	leadId?: string | null
	ehLead: boolean
	cpf: string | null
	telefone: string | null
}): string {
	if (!t.clienteId && t.leadId) {
		return `Lead da página de contato · sem CPF${t.telefone ? ` · WhatsApp ${mascararTelefone(t.telefone)}` : ''}`
	}
	return `${t.ehLead ? 'Lead' : 'Cliente'} · CPF ${t.cpf ?? '—'}`
}

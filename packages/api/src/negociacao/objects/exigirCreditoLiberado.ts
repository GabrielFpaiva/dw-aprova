import type { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada } from '@jornada/enums'
import type { JornadaRepository } from '@jornada/repositories'
import { EstadoLead } from '@lead/enums'
import type { LeadRepository } from '@lead/repositories'
import type { ApplicationErrors } from '@negociacao/errors'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * A jornada bloqueada pelo bureau (`BLOQUEADO_CORRETOR`, de antes da task 58) não abre negociação,
 * porque pularia a regra do `LiberarContinuacao`; o lead dela é a saída. A jornada em
 * `CPF_INFORMADO` não trava mais: desde a task 58 (o Serasa saiu do fluxo) não há consulta a esperar,
 * e o cliente parado ali antes disso ficaria travado sem saída.
 */
const CREDITO_PENDENTE: ReadonlySet<EstadoJornada> = new Set([EstadoJornada.BLOQUEADO_CORRETOR])

/**
 * A trava de crédito de toda negociação que nasce: vale para o `IniciarNegociacao` (B07, pela fila
 * de interesses) e para o `AbrirNegociacaoDireta` (B16), que o compõe. Antes só o segundo a tinha
 * (review do Codex na #97; anexo B da supertask de 29/09, item 19).
 *
 * **Lead vivo também trava** (task 18). O "Novo lead" da B01 cria o cliente do Hub sem jornada e
 * sem consulta, com o lead aberto: pela jornada ele passaria, e negociaria sem liberação. Enquanto o
 * lead não é `RECUPERADO`, a negociação espera o `LiberarContinuacao`, com motivo. A task 58 tirou o
 * Serasa do fluxo, não esta trava: o lead é o acompanhamento comercial, e a liberação é a decisão do
 * corretor (o nome da função e o código `CREDITO_NAO_LIBERADO` ficam pelo contrato com o site).
 *
 * **A linha do cliente fica travada** até o commit (review do Codex na #151). Abrir o lead e iniciar
 * a negociação do mesmo cliente eram leituras simples dos dois lados: cada um via "sem lead" / "sem
 * negociação", e o cliente acabava negociando com lead vivo. O `AbrirLead` trava a mesma linha e
 * confere a negociação ativa; quem chega segundo espera e vê o que o primeiro gravou. A ordem é a
 * das outras travas do cliente (a transferência de carteira também começa por ele).
 */
export async function exigirCreditoLiberado(
	clientes: ClienteRepository,
	jornadas: JornadaRepository,
	leads: LeadRepository,
	clienteId: string,
	tx: Transaction,
): Promise<void> {
	await clientes.travar(clienteId, tx)
	const jornada = await jornadas.findByClienteId(clienteId, tx)
	if (jornada && CREDITO_PENDENTE.has(jornada.estado)) {
		throw new BaseError<ApplicationErrors>('CREDITO_NAO_LIBERADO', { estado: jornada.estado })
	}
	const lead = await leads.findByClienteId(clienteId, tx)
	if (lead && lead.estado !== EstadoLead.RECUPERADO) {
		throw new BaseError<ApplicationErrors>('CREDITO_NAO_LIBERADO', { lead: lead.estado })
	}
}

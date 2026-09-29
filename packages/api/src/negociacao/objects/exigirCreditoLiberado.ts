import { EstadoJornada } from '@jornada/enums'
import type { JornadaRepository } from '@jornada/repositories'
import { EstadoLead } from '@lead/enums'
import type { LeadRepository } from '@lead/repositories'
import type { ApplicationErrors } from '@negociacao/errors'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * A jornada esperando o bureau (`CPF_INFORMADO`) ou bloqueada (`BLOQUEADO_CORRETOR`) não abre
 * negociação, porque pularia a regra do `LiberarContinuacao`. Cliente do Hub sem jornada (bureau
 * desligado) não tem o que esperar.
 */
const CREDITO_PENDENTE: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.CPF_INFORMADO,
	EstadoJornada.BLOQUEADO_CORRETOR,
])

/**
 * A trava de crédito de toda negociação que nasce: vale para o `IniciarNegociacao` (B07, pela fila
 * de interesses) e para o `AbrirNegociacaoDireta` (B16), que o compõe. Antes só o segundo a tinha
 * (review do Codex na #97; anexo B da supertask de 29/09, item 19).
 *
 * **Lead vivo também trava** (task 18). O "Novo lead" da B01 cria o cliente do Hub sem jornada e
 * sem consulta, com o lead aberto: pela jornada ele passaria, e negociaria sem crédito consultado
 * nem liberação. Enquanto o lead não é `RECUPERADO`, a negociação espera o `LiberarContinuacao`,
 * com motivo, como o bloqueado do bureau. Para o cliente do app nada muda: o lead dele nasce da
 * jornada bloqueada e só se recupera junto com ela.
 */
export async function exigirCreditoLiberado(
	jornadas: JornadaRepository,
	leads: LeadRepository,
	clienteId: string,
	tx: Transaction,
): Promise<void> {
	const jornada = await jornadas.findByClienteId(clienteId, tx)
	if (jornada && CREDITO_PENDENTE.has(jornada.estado)) {
		throw new BaseError<ApplicationErrors>('CREDITO_NAO_LIBERADO', { estado: jornada.estado })
	}
	const lead = await leads.findByClienteId(clienteId, tx)
	if (lead && lead.estado !== EstadoLead.RECUPERADO) {
		throw new BaseError<ApplicationErrors>('CREDITO_NAO_LIBERADO', { lead: lead.estado })
	}
}

import { FollowUp } from '@followup/entities'
import { EncerramentoDoFollowUp, type MotivoDoFollowUp } from '@followup/enums'
import type { FollowUpRepository } from '@followup/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface FollowUpAgendado {
	followUpId: string
	/** Falso quando o cliente já tinha um follow-up vivo, que continua valendo. */
	novo: boolean
	/** O dia do próximo contato (`aaaa-mm-dd`): o do novo, ou o que o vivo já tinha (review da #191). */
	proximoContatoEm: string
}

/**
 * Agenda o follow-up mensal do cliente, na transação de quem o motiva (a análise de crédito não
 * aprovada, o cancelamento pela parcela). Chamar **depois** das travas de quem chama: o `INSERT` toma
 * `FOR KEY SHARE` no cliente, na negociação e no processo, que o chamador já travou ou só leu, e o
 * follow-up é sempre a última linha travada — nenhum caminho trava o follow-up antes delas. Se o
 * chamador trava linhas que quem abre negociação do mesmo cliente espera depois de travar o cliente
 * `FOR UPDATE` (a negociação que ele encerra, a unidade), o cliente vem antes de todas
 * (`FollowUpRepository.travarClienteParaAgendar`; o `CancelarNegociacao`, review da #191).
 *
 * Um vivo por cliente (`follow_up_ativo_do_cliente`):
 * - o vivo que o cliente já tinha continua, com a data e o motivo dele (o crédito recusado e, na mesma
 *   negociação, o cancelamento pela parcela são o mesmo cliente parado);
 * - o vivo **retomado** (o cliente voltou a negociar depois dele: é o processo ou a negociação que agora
 *   acabou de não seguir) é encerrado como `RETOMOU`, e o novo toma o lugar.
 */
export async function agendarFollowUp(
	repositorio: FollowUpRepository,
	motivo: { clienteId: string; negociacaoId: string; processoId: string | null; motivo: MotivoDoFollowUp },
	agora: Date,
	tx: Transaction,
): Promise<FollowUpAgendado> {
	const vivo = await repositorio.ativoDoClienteTravado(motivo.clienteId, tx)
	if (vivo) {
		if (!(await repositorio.retomado(vivo.id.value, tx)))
			return { followUpId: vivo.id.value, novo: false, proximoContatoEm: vivo.proximoContatoEm }
		vivo.encerrar(EncerramentoDoFollowUp.RETOMOU, agora)
		await repositorio.salvar(vivo, tx)
	}
	const novo = FollowUp.agendar(motivo, agora)
	await repositorio.salvar(novo, tx)
	return { followUpId: novo.id.value, novo: true, proximoContatoEm: novo.proximoContatoEm }
}

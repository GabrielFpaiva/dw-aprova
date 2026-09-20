import type { EstadoLembrete } from '@visita/enums'
import { TipoLembrete } from '@visita/enums'

const HORA = 60 * 60 * 1000

export interface LembreteDevido {
	tipo: TipoLembrete
	enviarEm: Date
}

/** O que a fila devolve. Não é entidade: não tem comportamento, só estado que outro lê. */
export interface Lembrete extends LembreteDevido {
	id: string
	visitaId: string
	estado: EstadoLembrete
}

/** Os avisos disparados na hora da ação, que depois arrastam as antecedências junto. */
export type Gatilho = TipoLembrete.CONFIRMACAO | TipoLembrete.AVISO_ALTERACAO

/**
 * Lembrete no passado não nasce. A alternativa — gravar com `enviarEm` vencido — empurra
 * para o consumidor a decisão de ignorar o atrasado, e o primeiro cron a rodar dispararia
 * "sua visita é amanhã" sobre uma visita que já aconteceu.
 */
const antecedencias = (inicioEm: Date, agora: Date): LembreteDevido[] =>
	[
		{ tipo: TipoLembrete.LEMBRETE_24H, enviarEm: new Date(inicioEm.getTime() - 24 * HORA) },
		{ tipo: TipoLembrete.LEMBRETE_2H, enviarEm: new Date(inicioEm.getTime() - 2 * HORA) },
	].filter(lembrete => lembrete.enviarEm.getTime() > agora.getTime())

/**
 * O que o agendamento e a remarcação devem à fila: o aviso imediato mais as antecedências
 * que ainda cabem.
 *
 * Esta task grava e para aqui. Quem lê a fila e envia é `API · Auditoria, notificações e
 * rotinas periódicas` — o envio, o `pg_cron` e a escolha entre Expo Push e FCM são dela.
 */
export function lembretesDevidos(
	gatilho: Gatilho,
	inicioEm: Date,
	agora: Date = new Date(),
): LembreteDevido[] {
	return [{ tipo: gatilho, enviarEm: agora }, ...antecedencias(inicioEm, agora)]
}

export function lembretesDoCancelamento(agora: Date = new Date()): LembreteDevido[] {
	return [{ tipo: TipoLembrete.AVISO_CANCELAMENTO, enviarEm: agora }]
}

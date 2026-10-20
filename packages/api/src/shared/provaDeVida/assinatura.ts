import { createHmac, timingSafeEqual } from 'node:crypto'
import type { AvisoConferido } from './ProvaDeVidaProvider'

/** A Didit manda o aviso com até 5 minutos de diferença no `X-Timestamp` (docs.didit.me, webhooks). */
export const TOLERANCIA_DO_AVISO_EM_SEGUNDOS = 300

/** O `X-Signature` da Didit: HMAC-SHA256 dos bytes exatos do corpo, em hexadecimal. */
export function assinarAviso(corpoCru: string, segredo: string): string {
	return createHmac('sha256', segredo).update(corpoCru, 'utf8').digest('hex')
}

/** Assinatura e horário conferidos, a assinatura em tempo constante. */
export function avisoAssinado(
	corpoCru: string,
	assinatura: string | null,
	horario: string | null,
	segredo: string,
	agora: Date,
): boolean {
	if (!assinatura || !horario || !segredo) return false
	const enviadoEm = Number(horario)
	if (!Number.isFinite(enviadoEm)) return false
	if (Math.abs(agora.getTime() / 1000 - enviadoEm) > TOLERANCIA_DO_AVISO_EM_SEGUNDOS) return false
	const esperada = Buffer.from(assinarAviso(corpoCru, segredo), 'hex')
	const recebida = Buffer.from(assinatura, 'hex')
	return recebida.length === esperada.length && timingSafeEqual(recebida, esperada)
}

/**
 * O `timestamp` do corpo (assinado, e renovado a cada nova tentativa da Didit) dentro da mesma tolerância do
 * `X-Timestamp`, que não é assinado: sem isto, um aviso capturado voltaria para sempre com um cabeçalho de agora
 * (review do Codex na #300). Corpo sem o `timestamp` não passa: o envelope da Didit sempre o traz.
 */
export function corpoRecente(corpoCru: string, agora: Date): boolean {
	try {
		const enviadoEm = (JSON.parse(corpoCru) as { timestamp?: unknown } | null)?.timestamp
		return (
			typeof enviadoEm === 'number' &&
			Number.isFinite(enviadoEm) &&
			Math.abs(agora.getTime() / 1000 - enviadoEm) <= TOLERANCIA_DO_AVISO_EM_SEGUNDOS
		)
	} catch {
		return false
	}
}

/**
 * Só a sessão e o evento: o resto do corpo (a `decision`) não é lido, a API busca a decisão pela API. O aviso assinado
 * sem os dois é de outro tipo, e é ignorado (J7).
 */
export function lerAviso(corpoCru: string): AvisoConferido {
	try {
		const corpo = JSON.parse(corpoCru) as { session_id?: unknown; event_id?: unknown } | null
		if (typeof corpo?.session_id !== 'string' || typeof corpo.event_id !== 'string') return { tipo: 'OUTRO' }
		if (!corpo.session_id || !corpo.event_id) return { tipo: 'OUTRO' }
		return { tipo: 'SESSAO', sessaoId: corpo.session_id, eventoId: corpo.event_id }
	} catch {
		return { tipo: 'OUTRO' }
	}
}

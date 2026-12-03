import type { ApplicationErrors } from '@atendimento/errors'
import { LIMITE_DA_MENSAGEM_EM_BYTES } from '@atendimento/objects'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { InstagramMessenger } from './InstagramMessenger'

/** A versão da Graph API que a página de mensagens cita em 03/12/2026 (nota "Duda Meta"). */
export const GRAPH_API_VERSION = 'v27.0'
const SEND_API = `https://graph.instagram.com/${GRAPH_API_VERSION}/me/messages`
const TIMEOUT_MS = 10_000

const falha = (details: Record<string, unknown>): never => {
	throw new BaseError<ApplicationErrors>('FALHA_NO_ENVIO', details)
}

/**
 * Send API do Instagram (Instagram Login). O token é lido na hora de enviar, e não ao subir: a API sobe sem ele enquanto
 * o Render não tem as variáveis. Nem o token nem o texto entram no erro.
 */
@injectable()
export class GraphInstagramMessenger extends InstagramMessenger {
	async send(recipientId: string, text: string): Promise<string> {
		const token = process.env.INSTAGRAM_TOKEN
		if (!token) return falha({ motivo: 'INSTAGRAM_TOKEN ausente' })
		if (Buffer.byteLength(text, 'utf8') > LIMITE_DA_MENSAGEM_EM_BYTES)
			return falha({ motivo: 'acima de 1000 bytes' })

		const resposta = await tryCatchAsync(() =>
			fetch(SEND_API, {
				method: 'POST',
				headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
				body: JSON.stringify({ recipient: { id: recipientId }, message: { text } }),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			}),
		)
		if (!resposta.data) return falha({ motivo: 'rede', nome: (resposta.error as Error | undefined)?.name })
		if (!resposta.data.ok) return falha({ status: resposta.data.status })

		const corpo = await tryCatchAsync(() => resposta.data.json() as Promise<{ message_id?: unknown }>)
		const mid = corpo.data?.message_id
		if (typeof mid !== 'string' || !mid) return falha({ motivo: 'resposta sem message_id' })
		return mid
	}
}

import type { ApplicationErrors } from '@atendimento/errors'
import { LIMITE_DA_MENSAGEM_EM_BYTES } from '@atendimento/objects'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { InstagramMessenger, type PerfilNoInstagram } from './InstagramMessenger'

/** A versão que a documentação do login unificado cita em 07/12/2026 (nota "Duda Meta"). */
export const GRAPH_API_VERSION = 'v27.0'
const GRAPH = `https://graph.facebook.com/${GRAPH_API_VERSION}`

/**
 * O caminho do envio é a leitura provável, não confirmada: a Meta só o documenta, no login unificado, para a resposta a
 * comentário. Se o teste real mostrar outro, muda aqui. `/me` não serve: é o usuário do sistema, não a conta do Instagram.
 */
const urlDoEnvio = (contaId: string) => `${GRAPH}/${contaId}/messages`
const TIMEOUT_MS = 10_000

/** O log das rodadas não imprime `details`: sem esta linha, variável faltando e recusa da Meta ficam iguais lá. */
const falha = (details: { motivo?: string; status?: number; nome?: string; recusada?: true }): never => {
	console.error(`[atendimento] falha no envio ao Instagram: ${JSON.stringify(details)}`)
	throw new BaseError<ApplicationErrors>('FALHA_NO_ENVIO', details)
}

/**
 * Envio pelo Direct com o login unificado da Meta. O token e o id da conta da DW são lidos na hora de enviar, e não ao
 * subir: a API sobe sem eles enquanto o Render não tem as variáveis. Nem o token, nem o id, nem o texto entram no erro.
 */
@injectable()
export class GraphInstagramMessenger extends InstagramMessenger {
	async send(recipientId: string, text: string): Promise<string> {
		const token = process.env.INSTAGRAM_TOKEN
		if (!token) return falha({ motivo: 'INSTAGRAM_TOKEN ausente', recusada: true })
		const contaId = process.env.INSTAGRAM_ACCOUNT_ID
		if (!contaId) return falha({ motivo: 'INSTAGRAM_ACCOUNT_ID ausente', recusada: true })
		if (!/^[0-9]+$/.test(contaId))
			return falha({ motivo: 'INSTAGRAM_ACCOUNT_ID não é só dígito', recusada: true })
		if (Buffer.byteLength(text, 'utf8') > LIMITE_DA_MENSAGEM_EM_BYTES)
			return falha({ motivo: 'acima de 1000 bytes', recusada: true })

		const resposta = await tryCatchAsync(() =>
			fetch(urlDoEnvio(contaId), {
				method: 'POST',
				headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
				body: JSON.stringify({ recipient: { id: recipientId }, message: { text } }),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			}),
		)
		if (!resposta.data) return falha({ motivo: 'rede', nome: (resposta.error as Error | undefined)?.name })
		const { ok, status } = resposta.data
		// 4xx: a Meta recusou, não saiu. 5xx, rede e prazo: pode ter saído
		if (!ok) return falha({ status, ...(status < 500 ? { recusada: true } : {}) })

		const corpo = await tryCatchAsync(() => resposta.data.json() as Promise<{ message_id?: unknown }>)
		const mid = corpo.data?.message_id
		if (typeof mid !== 'string' || !mid) return falha({ motivo: 'resposta sem message_id' })
		return mid
	}

	async perfil(igsid: string): Promise<PerfilNoInstagram | null> {
		const token = process.env.INSTAGRAM_TOKEN
		if (!token) return null
		const url = `${GRAPH}/${encodeURIComponent(igsid)}?fields=name,username`
		const resposta = await tryCatchAsync(() =>
			fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) }),
		)
		if (!resposta.data?.ok) return null
		const corpo = await tryCatchAsync(
			() => resposta.data.json() as Promise<{ name?: unknown; username?: unknown }>,
		)
		const texto = (valor: unknown) => (typeof valor === 'string' && valor.trim() ? valor.trim() : null)
		return corpo.data ? { nome: texto(corpo.data.name), username: texto(corpo.data.username) } : null
	}
}

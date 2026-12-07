import { createHash, timingSafeEqual } from 'node:crypto'
import { assinaturaValida, eventosDoWebhook, formatoDoWebhook } from '@atendimento/objects'
import type { ReceberMensagem } from '@atendimento/usecases'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { BaseError } from '@shared/types/BaseError'
import { tryCatch, tryCatchAsync } from '@shared/utils/TryCatch'
import type { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

const CAMINHO = '/webhooks/instagram'
/** A rota é anônima e lê o corpo na memória antes do HMAC. Um lote de 1000 eventos da Meta cabe com folga. */
const LIMITE_DO_CORPO = 1024 * 1024

/** Compara em tempo constante textos de qualquer tamanho, pelo hash dos dois. */
const iguais = (a: string, b: string) =>
	timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

/**
 * O webhook do Instagram, fora do `Router`: a assinatura da Meta é do corpo cru, e o `Router` só entrega o JSON já lido.
 * Montado antes do CORS e da autenticação (`rotasCruas`): quem chama é a Meta, sem sessão. O conteúdo nunca vai ao log.
 *
 * Cada evento é uma execução de `ReceberMensagem`, com a própria transação. Um que falha responde 500, e a Meta reentrega
 * o lote inteiro: o que já foi gravado não duplica (pelo `mid`). Quando a saída diz `responder`, a conversa vai à fila
 * da Duda (`aoResponder`, o `Atendente.agendar`), que responde depois, fora desta requisição.
 */
export const webhookDoInstagram =
	(receber: () => ReceberMensagem, aoResponder: (conversaId: string) => void = () => {}) =>
	(app: Hono<HonoEnv>): void => {
		app.get(CAMINHO, c => {
			const esperado = process.env.INSTAGRAM_VERIFY_TOKEN
			const token = c.req.query('hub.verify_token') ?? ''
			const valido =
				c.req.query('hub.mode') === 'subscribe' && Boolean(esperado) && iguais(token, esperado ?? '')
			return valido ? c.text(c.req.query('hub.challenge') ?? '') : c.text('PROIBIDO', 403)
		})

		app.post(
			CAMINHO,
			bodyLimit({ maxSize: LIMITE_DO_CORPO, onError: c => c.text('CORPO_GRANDE_DEMAIS', 413) }),
			async c => {
				const segredo = process.env.INSTAGRAM_APP_SECRET
				if (!segredo) return c.text('WEBHOOK_DESLIGADO', 503)

				const corpo = new Uint8Array(await c.req.arrayBuffer())
				if (!assinaturaValida(corpo, c.req.header('x-hub-signature-256'), segredo)) {
					return c.text('ASSINATURA_INVALIDA', 401)
				}
				const lido = tryCatch(() => JSON.parse(new TextDecoder().decode(corpo)) as unknown)
				if (lido.error) return c.text('JSON_INVALIDO', 400)

				const eventos = eventosDoWebhook(lido.data)
				if (eventos.length === 0) {
					console.log(`[atendimento] webhook assinado sem evento lido: ${formatoDoWebhook(lido.data)}`)
				}
				const usecase = receber()
				for (const evento of eventos) {
					const feito = await tryCatchAsync(() => usecase.execute(evento))
					if (feito.error) {
						const codigo = feito.error instanceof BaseError ? feito.error.code : 'ERRO_INESPERADO'
						console.error(`[atendimento] 500 POST ${CAMINHO} ${codigo}\n${erroParaOLog(feito.error)}`)
						return c.text('ERRO', 500)
					}
					if (feito.data?.responder) aoResponder(feito.data.conversaId)
				}
				return c.text('EVENT_RECEIVED')
			},
		)
	}

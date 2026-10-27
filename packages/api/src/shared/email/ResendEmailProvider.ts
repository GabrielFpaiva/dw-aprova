import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import type { EmailErrors } from './EmailErrors'
import { EmailProvider, type EnvioDeEmail, validarDestinatario } from './EmailProvider'

interface RespostaDeErro {
	message?: string
	name?: string
}

@injectable()
export class ResendEmailProvider extends EmailProvider {
	private readonly apiKey: string
	private readonly remetente: string

	constructor() {
		super()

		const apiKey = process.env.RESEND_API_KEY
		const remetente = process.env.RESEND_FROM_EMAIL

		if (!apiKey || !remetente) {
			throw new Error('Defina RESEND_API_KEY e RESEND_FROM_EMAIL para enviar e-mail')
		}

		this.apiKey = apiKey
		this.remetente = remetente
	}

	async enviar(envio: EnvioDeEmail): Promise<void> {
		validarDestinatario(envio.para)

		const resposta = await tryCatchAsync(() =>
			fetch('https://api.resend.com/emails', {
				method: 'POST',
				headers: {
					authorization: `Bearer ${this.apiKey}`,
					'content-type': 'application/json',
					...(envio.idempotencia ? { 'idempotency-key': envio.idempotencia } : {}),
				},
				signal: envio.sinal,
				body: JSON.stringify({
					from: this.remetente,
					to: envio.para,
					subject: envio.assunto,
					html: envio.html,
					...(envio.texto === undefined ? {} : { text: envio.texto }),
				}),
			}),
		)

		if (!resposta.data) {
			throw new BaseError<EmailErrors>('FALHA_NO_ENVIO', { causa: resposta.error })
		}

		if (!resposta.data.ok) {
			const corpo = await tryCatchAsync(() => resposta.data.json() as Promise<RespostaDeErro>)
			throw new BaseError<EmailErrors>('FALHA_NO_ENVIO', {
				status: resposta.data.status,
				message: corpo.data?.message,
			})
		}
	}
}

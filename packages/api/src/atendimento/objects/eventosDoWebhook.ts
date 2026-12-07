import { z } from 'zod'

/** Uma mensagem do Direct, já tirada do formato da Meta. */
export interface EventoDoInstagram {
	/** O IGSID da pessoa: quem mandou, ou, no eco, quem recebeu. */
	contato: string
	mid: string
	texto: string
	em: Date
	/** Mandada pela conta da DW (pelo bot ou pela equipe). */
	eco: boolean
	anuncio: { id: string; titulo: string | null } | null
}

/** O anexo vira texto, e a URL fica de fora: a foto pode ser documento pessoal (spec, regras da Larissa). */
const ANEXOS: Record<string, string> = { image: '[foto]', audio: '[áudio]', video: '[vídeo]' }

const MensagemSchema = z.object({
	sender: z.object({ id: z.string().min(1) }),
	recipient: z.object({ id: z.string().min(1) }),
	timestamp: z.number().int().positive(),
	message: z.object({
		mid: z.string().min(1),
		text: z.string().optional(),
		is_echo: z.boolean().optional(),
		attachments: z.array(z.object({ type: z.string() })).optional(),
		// o anúncio fica em `message.referral`; o `messaging[].referral` é o link ig.me, sem anúncio (nota "Duda Meta")
		referral: z
			.object({
				ad_id: z.string().optional(),
				source: z.string().optional(),
				ads_context_data: z.object({ ad_title: z.string().optional() }).optional(),
			})
			.optional(),
	}),
})

const WebhookSchema = z.object({
	object: z.literal('instagram'),
	entry: z.array(z.object({ messaging: z.array(z.unknown()).optional() })),
})

const paraEvento = ({
	sender,
	recipient,
	timestamp,
	message,
}: z.infer<typeof MensagemSchema>): EventoDoInstagram | null => {
	const anexos = (message.attachments ?? []).map(({ type }) => ANEXOS[type] ?? '[anexo]')
	const texto = [message.text?.trim(), ...anexos].filter(Boolean).join(' ')
	if (!texto) return null
	const { referral } = message
	const doAnuncio = referral?.source === 'ADS' && referral.ad_id
	return {
		contato: message.is_echo ? recipient.id : sender.id,
		mid: message.mid,
		texto,
		// a Meta manda o `timestamp` do evento em milissegundos
		em: new Date(timestamp),
		eco: message.is_echo === true,
		anuncio: doAnuncio
			? { id: referral.ad_id as string, titulo: referral.ads_context_data?.ad_title ?? null }
			: null,
	}
}

/**
 * As mensagens de um POST do webhook. A Meta pode mandar até 1000 eventos num lote, e cada `entry[].messaging[]` se lê
 * sozinho: o que não é mensagem (leitura, reação) ou não tem o formato esperado fica de fora, sem derrubar o resto.
 */
export function eventosDoWebhook(corpo: unknown): EventoDoInstagram[] {
	const webhook = WebhookSchema.safeParse(corpo)
	if (!webhook.success) return []
	return webhook.data.entry
		.flatMap(entry => entry.messaging ?? [])
		.map(item => MensagemSchema.safeParse(item))
		.flatMap(lido => (lido.success ? [paraEvento(lido.data)] : []))
		.filter(evento => evento !== null)
}

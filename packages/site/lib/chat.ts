import { conversaNoWhatsapp, WHATSAPP } from './conteudo'

/** O mesmo teto do `ConversarNoChat` da API: acima dele ela recusa. */
export const TAMANHO_DA_MENSAGEM = 1000
/** A Duda consulta os imóveis e pensa antes de responder; passou disto, a pessoa vai para o WhatsApp. */
export const ESPERA_DO_CHAT_MS = 60_000

export const TEXTOS_DO_CHAT = {
	abrir: 'Tirar dúvida',
	balao: 'Oi, eu sou a Duda! Posso ajudar?',
	titulo: 'Duda',
	apresentacao: 'Assistente automática da DW',
	saudacao: 'Oi! Sou a Duda. Pode perguntar sobre os imóveis da DW ou sobre como comprar o seu.',
	escrevendo: 'A Duda está escrevendo…',
	semResposta: 'Não consegui responder agora. A equipe da DW atende você pelo WhatsApp.',
	whatsapp: 'Continuar no WhatsApp',
	pessoa: 'Falar com uma pessoa no WhatsApp',
} as const

export const WHATSAPP_DO_CHAT = conversaNoWhatsapp(
	WHATSAPP,
	'Olá! Conversei com a Duda no site da DW e quero tirar uma dúvida.',
)

export interface Fala {
	de: 'pessoa' | 'duda'
	texto: string
	/** Mostra o botão do WhatsApp embaixo desta fala. */
	whatsapp?: boolean
}

export interface ConversaNoAparelho {
	sessao: string | null
	falas: Fala[]
}

interface Opcoes {
	api?: string
	buscar?: typeof fetch
	esperaMs?: number
}

/** Se a API está com o chat ligado. Qualquer falha é não: sem a Duda, a janela não aparece. */
export async function chatLigado({
	api = process.env.NEXT_PUBLIC_API_URL,
	buscar = globalThis.fetch,
}: Opcoes = {}): Promise<boolean> {
	if (!api) return false
	try {
		const resposta = await buscar(`${api}/chat`, { signal: AbortSignal.timeout(10_000) })
		return resposta.ok && (await resposta.json())?.ligado === true
	} catch {
		return false
	}
}

const textos = (valor: unknown): valor is string[] =>
	Array.isArray(valor) && valor.every(item => typeof item === 'string')

/**
 * Manda a mensagem e devolve a conversa com a resposta. Nunca lança: o limite, a Duda desligada, a rede e o prazo viram uma
 * fala com o botão do WhatsApp, que é a saída de quem ficou sem resposta.
 */
export async function perguntar(
	{ sessao, falas }: ConversaNoAparelho,
	{
		api = process.env.NEXT_PUBLIC_API_URL,
		buscar = globalThis.fetch,
		esperaMs = ESPERA_DO_CHAT_MS,
	}: Opcoes = {},
): Promise<ConversaNoAparelho> {
	const semResposta = {
		sessao,
		falas: [...falas, { de: 'duda' as const, texto: TEXTOS_DO_CHAT.semResposta, whatsapp: true }],
	}
	try {
		const resposta = await buscar(`${api}/chat/mensagens`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ canal: 'SITE', texto: falas.at(-1)?.texto, ...(sessao ? { sessao } : {}) }),
			signal: AbortSignal.timeout(esperaMs),
		})
		if (!resposta.ok) return semResposta
		const lida = await resposta.json()
		if (typeof lida?.sessao !== 'string' || !textos(lida.respostas) || lida.respostas.length === 0)
			return semResposta
		const novas = lida.respostas.map(
			(texto: string, i: number): Fala => ({
				de: 'duda',
				texto,
				...(lida.whatsapp === true && i === lida.respostas.length - 1 ? { whatsapp: true } : {}),
			}),
		)
		return { sessao: lida.sessao, falas: [...falas, ...novas] }
	} catch {
		return semResposta
	}
}

const CHAVE_DO_BALAO = 'dw-chat-balao'
/** O balão espera a pessoa olhar a página antes de chamar. */
export const ESPERA_DO_BALAO_MS = 4000

/** Se o balão da Duda já foi fechado ou usado neste navegador. Sem armazenamento, conta como visto: não insiste a cada página. */
export function balaoVisto(): boolean {
	try {
		return localStorage.getItem(CHAVE_DO_BALAO) === '1'
	} catch {
		return true
	}
}

export function dispensarBalao(): void {
	try {
		localStorage.setItem(CHAVE_DO_BALAO, '1')
	} catch {
		// sem armazenamento, `balaoVisto` já responde que sim
	}
}

const CHAVE = 'dw-chat'
export const CONVERSA_VAZIA: ConversaNoAparelho = { sessao: null, falas: [] }

/** `sessionStorage`, e não `localStorage`: num aparelho dividido, a conversa some quando a aba fecha. */
export function lerConversa(): ConversaNoAparelho {
	try {
		const lida = JSON.parse(sessionStorage.getItem(CHAVE) ?? 'null')
		const valida =
			(lida?.sessao === null || typeof lida?.sessao === 'string') &&
			Array.isArray(lida.falas) &&
			lida.falas.every(
				(f: Fala | null) => (f?.de === 'pessoa' || f?.de === 'duda') && typeof f.texto === 'string',
			)
		return valida ? lida : CONVERSA_VAZIA
	} catch {
		return CONVERSA_VAZIA
	}
}

export function gravarConversa(conversa: ConversaNoAparelho): void {
	try {
		sessionStorage.setItem(CHAVE, JSON.stringify(conversa))
	} catch {
		// navegação privada sem armazenamento: a conversa vale enquanto a página estiver aberta
	}
}

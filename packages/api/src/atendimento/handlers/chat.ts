import { ConversarNoChat, SituacaoDoChat } from '@atendimento/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

const HORA_MS = 60 * 60 * 1000

/**
 * Cada mensagem paga uma chamada à IA, sem sessão de quem chama. Três limites por origem: o do minuto segura o laço, o da
 * hora segura quem manda devagar, e o do dia não deixa uma origem esgotar o teto de todos. Acima dos dois, o teto do dia (C-8) vale para todo mundo junto.
 */
const porMinuto = criarRateLimit()
const porHora = criarRateLimit({ limite: 60, janelaMs: HORA_MS })
/** Uma origem sozinha não gasta o teto do dia de todo mundo (Vigia na #426): é preciso mais de dez para chegar nele. */
const porDia = criarRateLimit({ limite: 25, janelaMs: 24 * HORA_MS })

/** O chat da Duda no site e no app. */
export const rotasDoChat: RouteRegistrar = rota => {
	rota.get('/chat', SituacaoDoChat)
	rota.post('/chat/mensagens', ConversarNoChat, {
		middlewares: [porMinuto, porHora, porDia],
		erros: { CHAT_DESLIGADO: 503, CHAT_NO_LIMITE: 503 },
	})
}

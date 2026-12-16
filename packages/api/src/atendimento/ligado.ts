import type { Conversa } from '@atendimento/entities'
import { ehDoChat } from '@atendimento/enums'

/**
 * A chave geral do atendimento (spec, "Chave geral"). Desligada, o webhook grava o que chega e o bot não responde nada.
 * Nasce desligada: só `ATENDIMENTO_LIGADO=true` liga. Lida a cada chamada, para valer sem reiniciar o teste.
 */
export const atendimentoLigado = (): boolean => process.env.ATENDIMENTO_LIGADO === 'true'

/** A chave do chat do site e do app (C-1): nasce desligada, e uma não depende da outra. */
export const chatLigado = (): boolean => process.env.CHAT_LIGADO === 'true'

/** D-37: com `ATENDIMENTO_SO_ANUNCIO=true`, a Duda só fala no Direct com quem veio de um anúncio; a equipe atende o resto. */
const soAnuncio = (): boolean => process.env.ATENDIMENTO_SO_ANUNCIO === 'true'

/** Se as chaves deixam a Duda falar nesta conversa. O estado dela (`botFala`) é outra pergunta. */
export const dudaAtende = ({ canal, anuncioId }: Pick<Conversa, 'canal' | 'anuncioId'>): boolean =>
	ehDoChat(canal) ? chatLigado() : atendimentoLigado() && (!soAnuncio() || anuncioId !== null)

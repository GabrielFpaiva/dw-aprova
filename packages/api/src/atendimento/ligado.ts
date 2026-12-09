import { type Canal, ehDoChat } from '@atendimento/enums'

/**
 * A chave geral do atendimento (spec, "Chave geral"). Desligada, o webhook grava o que chega e o bot não responde nada.
 * Nasce desligada: só `ATENDIMENTO_LIGADO=true` liga. Lida a cada chamada, para valer sem reiniciar o teste.
 */
export const atendimentoLigado = (): boolean => process.env.ATENDIMENTO_LIGADO === 'true'

/** A chave do chat do site e do app (C-1): nasce desligada, e uma não depende da outra. */
export const chatLigado = (): boolean => process.env.CHAT_LIGADO === 'true'

export const canalLigado = (canal: Canal): boolean => (ehDoChat(canal) ? chatLigado() : atendimentoLigado())

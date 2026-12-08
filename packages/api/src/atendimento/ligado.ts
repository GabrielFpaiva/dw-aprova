/**
 * A chave geral do atendimento (spec, "Chave geral"). Desligada, o webhook grava o que chega e o bot não responde nada.
 * Nasce desligada: só `ATENDIMENTO_LIGADO=true` liga. Lida a cada chamada, para valer sem reiniciar o teste.
 */
export const atendimentoLigado = (): boolean => process.env.ATENDIMENTO_LIGADO === 'true'

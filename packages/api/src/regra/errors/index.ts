/** O que a própria regra recusa, sem consultar nada. */
export type DomainErrors = 'REGRA_FORA_DO_INTERVALO' | 'REGRAS_SEM_MUDANCA'

/**
 * O que só se descobre no banco: outro administrador salvou entre a leitura e o Salvar. Sem isto
 * o segundo Salvar desfaria o primeiro sem que ninguém visse.
 */
export type ApplicationErrors = 'REGRAS_ALTERADAS_POR_OUTRO'

import { z } from 'zod'

/**
 * O pedaço da lista que a chamada quer.
 *
 * `limite` tem teto porque a alternativa é a listagem inteira: `GET /clientes` sem limite
 * devolve a tabela toda, e a tabela `cliente` cresce por rota pública. O default é o que o
 * app pede quando não pede nada.
 *
 * Offset e não cursor de propósito: a lista do Hub é ordenada por data e navegada por
 * página, e cursor só paga o próprio custo em lista grande com inserção no meio. Trocar
 * depois muda o schema de entrada, não os usecases — eles só repassam.
 */
export const LIMITE_PADRAO = 50
export const LIMITE_MAXIMO = 200

export interface Pagina {
	limite: number
	offset: number
}

/** `coerce` porque paginação chega na query string, onde todo número é texto. */
export const PaginaSchema = z.object({
	limite: z.coerce.number().int().min(1).max(LIMITE_MAXIMO).default(LIMITE_PADRAO),
	offset: z.coerce.number().int().min(0).default(0),
})

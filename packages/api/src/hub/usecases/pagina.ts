import { z } from 'zod'

/**
 * Task 42: a página pedida pelas listas do Hub (A03, B04, A07, A12), a partir de 1. Vem da URL como texto;
 * 0, negativa, fracionada ou que não é número é `ENTRADA_INVALIDA`.
 */
export const PaginaInput = z.coerce.number().int().min(1).default(1)

/**
 * Task 121: a página das filas de leads (A02, B02), sem padrão. Sem ela a resposta é a de antes (a lista
 * sem página), que o Hub de antes da task 122 ainda lê; sai com a 122.
 */
export const PaginaOpcionalInput = z.coerce.number().int().min(1).optional()

/** Onde a tela está, quantas por página e o total do recorte (aba, filtros e busca aplicados). */
export const PaginaOutput = z.object({ atual: z.number(), porPagina: z.number(), total: z.number() })

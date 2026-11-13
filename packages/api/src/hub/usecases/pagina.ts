import { z } from 'zod'

/**
 * Task 42: a página pedida pelas listas do Hub (A02, B02, A03, B04, A07, A12), a partir de 1; sem ela, a
 * primeira. Vem da URL como texto; 0, negativa, fracionada ou que não é número é `ENTRADA_INVALIDA`.
 */
export const PaginaInput = z.coerce.number().int().min(1).default(1)

/** Onde a tela está, quantas por página e o total do recorte (aba, filtros e busca aplicados). */
export const PaginaOutput = z.object({ atual: z.number(), porPagina: z.number(), total: z.number() })

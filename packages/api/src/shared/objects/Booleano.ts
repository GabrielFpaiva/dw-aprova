import { z } from 'zod'

/**
 * Um booleano que sobrevive à query string.
 *
 * `z.coerce.boolean()` é `Boolean(x)`, e em JavaScript toda string não vazia é verdadeira —
 * `'false'` e `'0'` viram `true`. Isso não é teoria: o `Router` monta a entrada como
 * `{...body, ...query, ...params}`, dando precedência à query, então
 * `PATCH /equipe/:id/ativo?ativo=false` **reativaria** quem se pediu para desativar, e
 * responderia 200 dizendo que deu certo.
 *
 * Aqui o texto é lido pelo que ele diz. O que não for um dos valores conhecidos é recusado
 * como entrada inválida, em vez de virar `true` calado.
 */
export const BooleanoSchema = z.union([
	z.boolean(),
	z.enum(['true', 'false', '1', '0']).transform(valor => valor === 'true' || valor === '1'),
])

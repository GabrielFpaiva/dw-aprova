import { z } from 'zod'

/**
 * O aceite da 03 · Consentimento no pedido da identificação (task 29, frente 3). A versão aceita é conferida contra
 * `TERMOS_ACEITOS_NA_ENTRADA` (`termos.ts`) no `IdentificarCliente`. O teto de 16 é o da coluna `termos_versao`.
 */
export const AceiteSchema = z.object({ versao: z.string().min(1).max(16) })

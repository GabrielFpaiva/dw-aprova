import { z } from 'zod'

/**
 * A versão dos termos que o app mostra na 03 · Consentimento e que a página `/termos` do site publica (task 29,
 * frente 3). Mudou o texto, muda a versão: o app de antes passa a receber `TERMOS_DESATUALIZADOS` e mostra a 03 de
 * novo. Sem import com alias: o app e o site leem este arquivo por caminho relativo.
 */
export const TERMOS_VIGENTES = '2026-10'

export const AceiteSchema = z.object({ versao: z.string().min(1).max(16) })

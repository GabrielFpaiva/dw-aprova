import type { estadoEmailNotificacao } from '@shared/db/drizzle/schema'
import { frequenciaEmail, tipoNotificacao } from '@shared/db/drizzle/schema'

/**
 * Os valores saem do schema, e não o contrário: o schema não importa por alias, para o
 * drizzle-kit carregar sem resolver `@shared`.
 */
export const TIPOS_NOTIFICACAO = tipoNotificacao.enumValues
export type TipoNotificacao = (typeof TIPOS_NOTIFICACAO)[number]

export type EstadoEmail = (typeof estadoEmailNotificacao.enumValues)[number]

export const FREQUENCIAS_EMAIL = frequenciaEmail.enumValues
export type FrequenciaEmail = (typeof FREQUENCIAS_EMAIL)[number]

import type { estadoEmailNotificacao } from '@shared/db/drizzle/schema'
import { frequenciaEmail, tipoNotificacao } from '@shared/db/drizzle/schema'

/**
 * Os valores saem do schema, e não o contrário: o schema não importa por alias, para o
 * drizzle-kit carregar sem resolver `@shared`.
 */
export const TIPOS_NOTIFICACAO = tipoNotificacao.enumValues
export type TipoNotificacao = (typeof TIPOS_NOTIFICACAO)[number]

/**
 * Os tipos que a preferência não desliga: cumprem obrigação legal e ficam registrados. Ficam fora
 * da `G04` — a tela mostra só `TIPOS_COM_PREFERENCIA`.
 */
export const TIPOS_OBRIGATORIOS: readonly TipoNotificacao[] = ['AVISO_LGPD']

export const TIPOS_COM_PREFERENCIA = TIPOS_NOTIFICACAO.filter(tipo => !TIPOS_OBRIGATORIOS.includes(tipo)) as [
	TipoNotificacao,
	...TipoNotificacao[],
]

export type EstadoEmail = (typeof estadoEmailNotificacao.enumValues)[number]

export const FREQUENCIAS_EMAIL = frequenciaEmail.enumValues
export type FrequenciaEmail = (typeof FREQUENCIAS_EMAIL)[number]

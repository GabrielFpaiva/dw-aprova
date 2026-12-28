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

/**
 * Os tipos que não esperam o resumo das 8 h (review da #189): o envio do lead vence em 5 minutos, e no
 * resumo do dia seguinte não serviria para nada. Os da distribuição automática (cobrança e devolução, 08/12/2026)
 * contam horas, pelo mesmo motivo. Com o resumo escolhido, saem na hora; desligados na `G04`,
 * não saem.
 */
export const TIPOS_SO_NA_HORA: readonly TipoNotificacao[] = [
	'LEAD_ENVIADO',
	'LEAD_SEM_CONTATO',
	'LEAD_DEVOLVIDO',
	'DISTRIBUICAO_PAUSADA',
	'CONVERSA_PARA_A_EQUIPE',
]

export const TIPOS_COM_PREFERENCIA = TIPOS_NOTIFICACAO.filter(tipo => !TIPOS_OBRIGATORIOS.includes(tipo)) as [
	TipoNotificacao,
	...TipoNotificacao[],
]

export type EstadoEmail = (typeof estadoEmailNotificacao.enumValues)[number]

export const FREQUENCIAS_EMAIL = frequenciaEmail.enumValues
export type FrequenciaEmail = (typeof FREQUENCIAS_EMAIL)[number]

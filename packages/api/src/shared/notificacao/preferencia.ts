import {
	type EstadoEmail,
	type FrequenciaEmail,
	TIPOS_OBRIGATORIOS,
	TIPOS_SO_NA_HORA,
	type TipoNotificacao,
} from './enums'

/** O que a tela `G04` guarda: quais tipos não mandam e-mail, e se o e-mail sai na hora ou no resumo. */
export interface Preferencia {
	readonly tiposSemEmail: readonly TipoNotificacao[]
	readonly frequencia: FrequenciaEmail
}

/**
 * Quem nunca abriu a `G04` recebe tudo, na hora: alerta que ninguém recebe é o risco maior, e
 * desligar é um clique.
 */
export const PREFERENCIA_PADRAO: Preferencia = { tiposSemEmail: [], frequencia: 'NA_HORA' }

/**
 * O estado do e-mail de uma notificação, decidido quando ela nasce. Mudar a preferência depois
 * não reescreve as que já existem.
 */
export function decidirEmail(
	tipo: TipoNotificacao,
	preferencia: Preferencia = PREFERENCIA_PADRAO,
): EstadoEmail {
	if (TIPOS_OBRIGATORIOS.includes(tipo)) return 'PENDENTE'
	if (preferencia.tiposSemEmail.includes(tipo)) return 'DESLIGADO'
	if (preferencia.frequencia === 'RESUMO_DIARIO' && !TIPOS_SO_NA_HORA.includes(tipo))
		return 'AGUARDANDO_RESUMO'
	return 'PENDENTE'
}

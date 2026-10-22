export { DespachoDeNotificacoes, definirDespacho, despacharNotificacoes } from './despacho'
export { emailDaNotificacao, emailDoLembrete } from './email'
export {
	type EstadoEmail,
	FREQUENCIAS_EMAIL,
	type FrequenciaEmail,
	TIPOS_COM_PREFERENCIA,
	TIPOS_NOTIFICACAO,
	TIPOS_OBRIGATORIOS,
	type TipoNotificacao,
} from './enums'
export { decidirEmail, PREFERENCIA_PADRAO, type Preferencia } from './preferencia'

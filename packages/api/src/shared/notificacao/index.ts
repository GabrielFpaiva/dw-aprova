export { DespachoDeNotificacoes, definirDespacho, despacharNotificacoes } from './despacho'
export { emailDaNotificacao } from './email'
export {
	type EstadoEmail,
	FREQUENCIAS_EMAIL,
	type FrequenciaEmail,
	TIPOS_NOTIFICACAO,
	type TipoNotificacao,
} from './enums'
export { decidirEmail, PREFERENCIA_PADRAO, type Preferencia } from './preferencia'

import { TelaId } from '../../../api/src/jornada/enums/TelaId'

/**
 * Identidade e pré-aprovação dependem da face (frente 4). Até lá o cliente que chega nelas vê o explorar com o
 * aviso "Em breve você confirma sua identidade por aqui" (spec da frente 3, decisão 3).
 */
const FORA_DO_APP_POR_ENQUANTO = new Set<string>([
	TelaId.IDENTIDADE_INTRO,
	TelaId.FACE_PREPARANDO,
	TelaId.FACE_NAO_DEU_CERTO,
	TelaId.IDENTIDADE_CONFIRMADA,
	TelaId.PREAPROVACAO_INTRO,
	TelaId.DOCUMENTOS_CLT,
	TelaId.PREAPROVACAO_EM_ANALISE,
	TelaId.PREAPROVACAO_APROVADA,
	TelaId.PREAPROVACAO_PENDENTE,
	TelaId.PREAPROVACAO_RECUSADA,
	TelaId.CONTA_LIBERADA,
])

/** O app nunca deduz a próxima tela: ela vem do `GET /jornada` (spec, decisão 5). */
export const ROTA_DA_TELA: Record<TelaId, string> = {
	[TelaId.ANALISANDO]: '/analisando',
	[TelaId.RESULTADO_PRECISA_AVALIAR]: '/explorar',
	[TelaId.EXPLORAR]: '/explorar',
	[TelaId.IDENTIDADE_INTRO]: '/explorar',
	[TelaId.FACE_PREPARANDO]: '/explorar',
	[TelaId.FACE_NAO_DEU_CERTO]: '/explorar',
	[TelaId.IDENTIDADE_CONFIRMADA]: '/explorar',
	[TelaId.PREAPROVACAO_INTRO]: '/explorar',
	[TelaId.DOCUMENTOS_CLT]: '/explorar',
	[TelaId.PREAPROVACAO_EM_ANALISE]: '/explorar',
	[TelaId.PREAPROVACAO_APROVADA]: '/explorar',
	[TelaId.PREAPROVACAO_PENDENTE]: '/explorar',
	[TelaId.PREAPROVACAO_RECUSADA]: '/explorar',
	[TelaId.CONTA_LIBERADA]: '/explorar',
}

/** Tela que o app ainda não conhece (a API à frente) vai para o explorar, nunca para a tela em branco. */
export function rotaDaTela(tela: string): string {
	return (ROTA_DA_TELA as Record<string, string>)[tela] ?? '/explorar'
}

export function pedeAvisoDeIdentidade(tela: string): boolean {
	return FORA_DO_APP_POR_ENQUANTO.has(tela)
}

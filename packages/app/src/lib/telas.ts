import { TelaId } from '../../../api/src/jornada/enums/TelaId'

/**
 * O app nunca deduz a próxima tela: ela vem do `GET /jornada` (frente 3, decisão 5). A identidade tem rota própria
 * desde a frente 4; a pré-aprovação e a conta entram na PR F2 (até lá, o explorar). Sem a Didit, a API manda o
 * explorar no lugar da 04A (`telaNoApp`), e o explorar mostra a faixa "Em breve" (`faixaDoExplorar`).
 */
export const ROTA_DA_TELA: Record<TelaId, string> = {
	[TelaId.ANALISANDO]: '/analisando',
	[TelaId.RESULTADO_PRECISA_AVALIAR]: '/explorar',
	[TelaId.EXPLORAR]: '/explorar',
	[TelaId.IDENTIDADE_INTRO]: '/identidade',
	// a captura é da Didit: a jornada parada no documento recomeça na 04A
	[TelaId.FACE_PREPARANDO]: '/identidade',
	[TelaId.FACE_NAO_DEU_CERTO]: '/identidade/nao-confirmada',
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

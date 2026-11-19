import { TelaId } from '../../../api/src/jornada/enums/TelaId'

/**
 * O app nunca deduz a próxima tela: ela vem do `GET /jornada` (frente 3, decisão 5). A identidade tem rota própria
 * desde a frente 4, e a pré-aprovação e a conta desde a PR F2 (em análise, o cliente vê os imóveis com a faixa). Com a identidade desligada, a API manda o
 * explorar no lugar da 04A (`telaNoApp`), e o explorar mostra a faixa "Em breve" (`faixaDoExplorar`).
 */
export const ROTA_DA_TELA: Record<TelaId, string> = {
	[TelaId.ANALISANDO]: '/analisando',
	[TelaId.RESULTADO_PRECISA_AVALIAR]: '/explorar',
	[TelaId.EXPLORAR]: '/explorar',
	[TelaId.IDENTIDADE_INTRO]: '/identidade',
	// a captura é do app (`/identidade/captura`): a jornada parada no documento recomeça na 04A
	[TelaId.FACE_PREPARANDO]: '/identidade',
	[TelaId.FACE_NAO_DEU_CERTO]: '/identidade/nao-confirmada',
	[TelaId.IDENTIDADE_CONFIRMADA]: '/pre-aprovacao',
	[TelaId.PREAPROVACAO_INTRO]: '/pre-aprovacao',
	[TelaId.DOCUMENTOS_CLT]: '/pre-aprovacao/documentos',
	[TelaId.PREAPROVACAO_EM_ANALISE]: '/explorar',
	[TelaId.PREAPROVACAO_APROVADA]: '/conta',
	[TelaId.PREAPROVACAO_PENDENTE]: '/pre-aprovacao/documentos',
	[TelaId.PREAPROVACAO_RECUSADA]: '/pre-aprovacao/recusada',
	[TelaId.CONTA_LIBERADA]: '/conta',
	// sem nome ou telefone no cadastro, em qualquer estado (task 119, D-2)
	[TelaId.DADOS_DE_CONTATO]: '/contato',
}

/** Tela que o app ainda não conhece (a API à frente) vai para o explorar, nunca para a tela em branco. */
export function rotaDaTela(tela: string): string {
	return (ROTA_DA_TELA as Record<string, string>)[tela] ?? '/explorar'
}

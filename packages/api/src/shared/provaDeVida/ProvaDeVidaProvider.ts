/**
 * A porta da identidade do app (task 29, frente 4). Desde 17/11 a conferência é no celular do cliente, sem fornecedor
 * (spec `2026-11-17-task-29-identidade-no-celular-design.md`): a porta só diz se a identidade existe em produção.
 * `IDENTIDADE_NO_CELULAR=true` liga (`IdentidadeNoCelular`); sem ela, `ProvaDeVidaNaoConfigurada`, e o `telaNoApp`
 * manda ao explorar com a faixa "Em breve", e a trava da negociação do cliente do app fica desligada (R2).
 */
export abstract class ProvaDeVidaProvider {
	abstract readonly configurado: boolean
}

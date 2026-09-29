/**
 * `history.length` é 1 numa aba nova: não há para onde voltar dentro do site. Mas histórico
 * sozinho não basta — um link externo com `target=_blank` também abre com histórico vazio zerado
 * por trás, e "voltar" levaria para fora do site. Por isso também exige que o `referrer` seja
 * desta mesma origem: só aí "voltar" garante que o passo anterior é do próprio Hub.
 *
 * Desde que o Hub troca de tela pelo router, o `referrer` é o do carregamento da página e não muda
 * a cada clique. Uma tela aberta pelo router (`chegouPeloRouter`, em `navegacao.ts`) diz o mesmo
 * que ele dizia: o passo anterior do histórico é desta página, logo do Hub.
 */
export function destinoDoVoltar(
	tamanhoDoHistorico: number,
	referrer: string,
	origem: string,
	chegouPeloRouter = false,
): 'voltar' | '/dwhub' {
	return tamanhoDoHistorico > 1 && (chegouPeloRouter || referrer.startsWith(origem)) ? 'voltar' : '/dwhub'
}

/**
 * `history.length` é 1 numa aba nova: não há para onde voltar dentro do site. Mas histórico
 * sozinho não basta — um link externo com `target=_blank` também abre com histórico vazio zerado
 * por trás, e "voltar" levaria para fora do site. Por isso também exige que o `referrer` seja
 * desta mesma origem: só aí "voltar" garante que o passo anterior é do próprio Hub.
 */
export function destinoDoVoltar(
	tamanhoDoHistorico: number,
	referrer: string,
	origem: string,
): 'voltar' | '/dwhub' {
	return tamanhoDoHistorico > 1 && referrer.startsWith(origem) ? 'voltar' : '/dwhub'
}

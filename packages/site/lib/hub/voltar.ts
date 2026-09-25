/** `history.length` é 1 numa aba nova: não há para onde voltar dentro do site. */
export function destinoDoVoltar(tamanhoDoHistorico: number): 'voltar' | '/dwhub' {
	return tamanhoDoHistorico > 1 ? 'voltar' : '/dwhub'
}

/**
 * A matemática do carrossel de empreendimentos da home, fora do componente para ter teste.
 *
 * A faixa é uma área de rolagem horizontal de verdade, e o "desfile" é o `scrollLeft`
 * crescendo sozinho. Assim o toque arrasta a faixa com a rolagem nativa do navegador (com
 * inércia e tudo), e quem pediu menos movimento rola à mão a mesma faixa, parada.
 *
 * O laço é o grupo de cards repetido: quando a rolagem completa um período (a distância do
 * começo de uma cópia ao começo da seguinte), ela volta um período inteiro — e como a cópia
 * seguinte é idêntica, o salto não se vê.
 */

/** Maior passo de um quadro, em ms: aba que volta do fundo não pode dar um salto de uma vez. */
const PASSO_MAXIMO = 100

/**
 * Quantas cópias do grupo a faixa precisa. Duas no mínimo, e mais quando o grupo é mais
 * estreito que a janela: sem rolagem de sobra de um período inteiro, o laço emenda num vazio.
 */
export function copiasDoLaco(periodo: number, janela: number): number {
	if (!(periodo > 0)) return 2
	return Math.max(2, Math.ceil(janela / periodo) + 1)
}

/** A posição trazida para dentro de `[0, periodo)`. */
export function noLaco(posicao: number, periodo: number): number {
	if (!(periodo > 0)) return posicao
	return ((posicao % periodo) + periodo) % periodo
}

/** Anda `velocidade` px/s por `ms` milissegundos, sem sair do laço. */
export function avancarNoLaco(posicao: number, ms: number, velocidade: number, periodo: number): number {
	const passo = Math.min(Math.max(ms, 0), PASSO_MAXIMO)
	return noLaco(posicao + (velocidade * passo) / 1000, periodo)
}

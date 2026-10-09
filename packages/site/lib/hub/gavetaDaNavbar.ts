/**
 * Quando a navbar vira gaveta (task 47). Até a task, só abaixo de 900 px: a 1024 a do Gerente (seis
 * áreas, a busca, o sino e a ação verde) passava do padding, a página rolava de lado e a busca sumia.
 * Agora também quando o conteúdo, com a busca no mínimo, não cabe: o que vaza depende do papel e da
 * ação da tela, não só da largura, e nenhum número fixo entre 900 e 1280 serviria a todos.
 *
 * A busca é a única peça que encolhe, e encolher é o que o pen faz (o placeholder sai com reticências).
 * Abaixo do mínimo ela deixa de servir, e a gaveta, onde ela ocupa a linha inteira, é melhor.
 */
export const BUSCA_MINIMA = 120

/** Abaixo disto a navbar é sempre gaveta (o piso de antes, item 13 do anexo B). */
export const LARGURA_DA_GAVETA = 900

export interface MedidaDaNavbar {
	/** A janela tem até `LARGURA_DA_GAVETA`. */
	estreita: boolean
	/** A largura do conteúdo da barra inteira (o `scrollWidth`, medido sem a gaveta). */
	conteudo: number
	/** A largura da busca global nessa medida; `null` sem busca (o financeiro). */
	busca: number | null
	/** A largura que a barra tem (o `clientWidth`). */
	disponivel: number
}

export function navbarEmGaveta({ estreita, conteudo, busca, disponivel }: MedidaDaNavbar): boolean {
	if (estreita) return true
	const necessaria = busca === null ? conteudo : conteudo - busca + BUSCA_MINIMA
	return necessaria > disponivel
}

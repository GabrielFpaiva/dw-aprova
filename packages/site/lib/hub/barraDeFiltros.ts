/**
 * As regras puras da barra de filtros das listas (125-A, L-1): quais filtros estão ligados, o texto do
 * "N de M" e o que o "Limpar tudo" apaga. A barra (`BarraDeFiltros`) só desenha o que sai daqui.
 */
import type { MudancaDeFiltros } from './filtrosNaUrl'

/** Uma dimensão de filtro da barra: o que as regras precisam dela (a barra acrescenta o ícone). */
export interface DimensaoDaBarra {
	/** A chave da URL: 'triagem', 'origem', 'corretor'. */
	chave: string
	/** 'Triagem', 'Origem', 'Corretor': o chip diz "Origem: Instagram". */
	nome: string
	/** As opções, sem a de "todos". */
	opcoes: readonly { id: string; rotulo: string }[]
	/** O valor da URL; `null` (ou vazio, o "todos" do `comTodos`) é nenhum. */
	escolhido: string | null
	/** 'Todas as triagens': a primeira opção do menu e da folha. */
	todos: string
	/** O texto do filtro que está na URL mas saiu das opções; só nas dimensões cujas opções vêm da leitura. */
	ausente?: string
}

export interface ChipDeFiltro {
	chave: string
	rotulo: string
}

/**
 * Os chips da barra: uma por dimensão com filtro, na ordem das dimensões. `escolhido` fora das opções (a
 * opção que sumiu) vira "<nome>: <ausente>" quando a dimensão traz `ausente`; sem ele não vira chip, porque
 * o `lerFiltro` já descartou o valor fora da lista. A busca, a aba e a ordem não são chips. O `n` do
 * "Filtrar (n)" é o tamanho da lista.
 */
export function filtrosLigados(dimensoes: readonly DimensaoDaBarra[]): ChipDeFiltro[] {
	const chips: ChipDeFiltro[] = []
	for (const { chave, nome, opcoes, escolhido, ausente } of dimensoes) {
		if (escolhido === null || escolhido === '') continue
		const opcao = opcoes.find(o => o.id === escolhido)
		if (opcao) chips.push({ chave, rotulo: `${nome}: ${opcao.rotulo}` })
		else if (ausente) chips.push({ chave, rotulo: `${nome}: ${ausente}` })
	}
	return chips
}

const valido = (n: number | undefined): n is number => n !== undefined && Number.isInteger(n) && n >= 0

const formatador = new Intl.NumberFormat('pt-BR')
/** `+ 0` tira o sinal do -0, que o `Intl` imprimiria "-0". */
const milhar = (n: number) => formatador.format(n + 0)

/**
 * O "N de M leads" da barra. `null` quando o total é indefinido, inválido (NaN, negativo, não inteiro) ou
 * a lista está relendo. Com `daAba` indefinido, inválido ou não maior que o total, só "N <unidade>"; com o
 * total menor que o da aba, "N de M <plural>". O singular só vale com N = 1 e sem "de M".
 */
export function textoDoTotal(
	total: number | undefined,
	daAba: number | undefined,
	unidade: readonly [singular: string, plural: string],
): string | null {
	if (!valido(total)) return null
	const [singular, plural] = unidade
	if (valido(daAba) && total < daAba) return `${milhar(total)} de ${milhar(daAba)} ${plural}`
	return `${milhar(total)} ${total === 1 ? singular : plural}`
}

/** O "Limpar tudo" só aparece com algum chip (`n` ≥ 1) ou com busca que não é só espaço. */
export function mostrarLimparTudo(chips: number, busca: string): boolean {
	return chips >= 1 || busca.trim() !== ''
}

/**
 * O que o "Limpar tudo" manda numa só troca: `null` em toda chave das dimensões e na busca. A aba e a ordem
 * não estão aqui, então ficam.
 */
export function mudancasDeLimparTudo(dimensoes: readonly Pick<DimensaoDaBarra, 'chave'>[]): MudancaDeFiltros {
	const mudancas: MudancaDeFiltros = {}
	for (const { chave } of dimensoes) mudancas[chave] = null
	mudancas.busca = null
	return mudancas
}

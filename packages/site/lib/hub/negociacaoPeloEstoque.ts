/**
 * O "Iniciar negociação" do verde da navbar da B10. A B07 exige o cliente (`?cliente=`) e confirma um
 * interesse dele, então o botão abre um diálogo que escolhe o cliente e leva à B07.
 */

/**
 * O único estado de interesse que o `IniciarNegociacao` aceita (os outros dão
 * `INTERESSE_NAO_ESTA_PRONTO`): o mesmo que liga o "Iniciar negociação" da B05. Iniciar antes da
 * escolha é o "Iniciar negociação" do detalhe do cliente (B16), pela B10 em modo de escolha.
 */
const PRONTO = 'UNIDADE_ESCOLHIDA'

/**
 * O pedaço de `GET /hub/corretor/interesses` (InteressesDoCorretorOutputSchema) que o diálogo usa: a
 * leitura da B05, uma linha por interesse vivo da carteira, sem limite de linhas. A carteira (B04) não
 * serve: a etapa dela é só a do interesse mais recente e ela corta em 50 clientes.
 */
export interface InteresseParaEscolher {
	clienteId: string
	cliente: string
	unidade: string
	estado: string
}

/** As opções do diálogo: os clientes com unidade escolhida, uma vez cada, por nome. */
export function clientesParaNegociar(
	interesses: readonly InteresseParaEscolher[],
): { valor: string; rotulo: string }[] {
	const porCliente = new Map<string, { nome: string; unidades: string[] }>()
	for (const i of interesses) {
		if (i.estado !== PRONTO) continue
		const cliente = porCliente.get(i.clienteId) ?? { nome: i.cliente, unidades: [] }
		cliente.unidades.push(i.unidade)
		porCliente.set(i.clienteId, cliente)
	}
	return [...porCliente.entries()]
		.sort(([, a], [, b]) => a.nome.localeCompare(b.nome, 'pt-BR'))
		.map(([id, c]) => ({
			valor: id,
			rotulo: `${c.nome} · ${c.unidades.length === 1 ? c.unidades[0] : `${c.unidades.length} unidades escolhidas`}`,
		}))
}

/** A B07 do cliente escolhido. */
export function destinoDaNovaNegociacao(clienteId: string): string {
	return `/dwhub/negociacoes/nova?cliente=${encodeURIComponent(clienteId)}`
}

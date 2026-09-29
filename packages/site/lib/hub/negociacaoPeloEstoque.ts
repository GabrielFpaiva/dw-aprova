/**
 * O "Iniciar negociação" do verde da navbar da B10. A B07 exige o cliente (`?cliente=`) e escolhe a
 * unidade entre os interesses dele, então o botão abre um diálogo que escolhe o cliente e leva à B07.
 */

/**
 * As etapas da carteira em que o cliente tem interesse em aberto e nenhuma negociação: são as que a
 * B07 consegue abrir. Sem interesse (`SEM_NEGOCIACAO`, `SEM_CONTATO`) a B07 abriria vazia; com
 * negociação, a API recusaria (`CLIENTE_JA_NEGOCIA`).
 */
const ETAPAS_COM_INTERESSE_EM_ABERTO: ReadonlySet<string> = new Set([
	'INTERESSE_RECEBIDO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
])

export interface ClienteParaEscolher {
	id: string
	nome: string
	/** Já mascarado pela API. */
	cpf: string
	etapa: string
}

/** As opções do diálogo: os clientes que a B07 consegue abrir, por nome. */
export function clientesParaNegociar(
	clientes: readonly ClienteParaEscolher[],
): { valor: string; rotulo: string }[] {
	return clientes
		.filter(c => ETAPAS_COM_INTERESSE_EM_ABERTO.has(c.etapa))
		.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
		.map(c => ({ valor: c.id, rotulo: `${c.nome} · ${c.cpf}` }))
}

/** A B07 do cliente escolhido. */
export function destinoDaNovaNegociacao(clienteId: string): string {
	return `/dwhub/negociacoes/nova?cliente=${encodeURIComponent(clienteId)}`
}

import { data } from './formatar'

/**
 * A negociação cancelada mais recente do cliente sem negociação que conta (`negociacaoCancelada` do
 * detalhe do cliente, task 44). `id` nulo quando quem lê não abre a B08 dela.
 */
export interface NegociacaoCanceladaLida {
	id: string | null
	unidade: string
	/** Texto ISO no JSON da leitura. */
	canceladaEm: Date | string
}

/**
 * O texto das abas Negociação e Financiamento sem negociação que quem lê abra: a que ficou com o corretor
 * antigo (a entregue, na troca de carteira), a cancelada, ou nenhuma.
 */
export function textoSemNegociacao(
	cancelada: NegociacaoCanceladaLida | null | undefined,
	deOutroCorretor?: { unidade: string } | null,
): string {
	if (deOutroCorretor)
		return `A negociação de ${deOutroCorretor.unidade} ficou com o corretor anterior deste cliente.`
	if (!cancelada) return 'Este cliente ainda não tem negociação.'
	return `A negociação de ${cancelada.unidade} foi cancelada em ${data(new Date(cancelada.canceladaEm))}.`
}

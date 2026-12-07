import type { TomSelo } from '@/components/hub/Selo'

/**
 * A etiqueta do crédito na carteira (task 72, a partir da 65): na etapa "Financiamento", o processo que
 * espera a análise de crédito e o crédito não aprovado (o processo encerrou, a negociação não). A API a
 * manda num campo à parte (`credito`), e não como etapa nova: a tela de antes lê a etapa sem fallback.
 * A lista e a ordem do `CREDITOS_NA_CARTEIRA` da API (`creditoNaCarteira.test.ts` compara).
 */
export const CREDITOS_NA_CARTEIRA = [
	{
		id: 'AGUARDANDO_ANALISE',
		/** O rótulo do filtro, por extenso; o selo da linha é o curto, que cabe na coluna. */
		rotulo: 'Aguardando análise de crédito',
		selo: { rotulo: 'Aguardando análise', tom: 'warn' },
		vazio: 'Nenhum cliente esperando a análise de crédito.',
	},
	{
		id: 'NAO_APROVADO',
		rotulo: 'Crédito não aprovado',
		selo: { rotulo: 'Crédito não aprovado', tom: 'danger' },
		vazio: 'Nenhum cliente com o crédito não aprovado.',
	},
] as const satisfies readonly {
	id: string
	rotulo: string
	selo: { rotulo: string; tom: TomSelo }
	vazio: string
}[]

export type CreditoNaCarteira = (typeof CREDITOS_NA_CARTEIRA)[number]['id']
export const IDS_DOS_CREDITOS: readonly CreditoNaCarteira[] = CREDITOS_NA_CARTEIRA.map(c => c.id)

/**
 * O selo da linha: o do crédito, quando há; senão, o da etapa. O valor que o site não conhece (a API subiu
 * com um novo) deixa o selo da etapa, em vez de quebrar a linha.
 */
export function seloNaCarteira(
	etapa: { rotulo: string; tom: TomSelo },
	credito: string | null | undefined,
): { rotulo: string; tom: TomSelo } {
	return CREDITOS_NA_CARTEIRA.find(c => c.id === credito)?.selo ?? etapa
}

/** A frase da carteira vazia com o filtro do crédito. */
export function vazioDoCredito(credito: CreditoNaCarteira): string {
	return CREDITOS_NA_CARTEIRA.find(c => c.id === credito)?.vazio ?? 'Nenhum cliente com esse filtro.'
}

/**
 * O crédito que a tela mostra escolhido: o da URL, só se a leitura diz que o aplicou (review da #192).
 *
 * `doCaminhoAnterior`: a leitura à vista é a do caminho anterior (`manterAoTrocar`, a nova ainda lê). O que ela aplicou
 * não diz nada do pedido em voo, e o eco desfazia na hora a escolha no painel: enquanto a nova lê, vale o crédito da
 * URL. Quando a leitura do pedido chega, o eco volta a decidir.
 */
export function creditoNaTela(
	credito: CreditoNaCarteira | null,
	recorte: { credito: string | null },
	doCaminhoAnterior = false,
): CreditoNaCarteira | null {
	return credito !== null && (doCaminhoAnterior || recorte.credito === credito) ? credito : null
}

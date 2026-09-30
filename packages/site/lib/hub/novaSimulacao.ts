/**
 * O "Nova simulação" do verde da navbar do correspondente (A03, A07; a C01 perdeu o dela na task 55). A simulação é sempre de um
 * processo, então o botão abre um diálogo que escolhe o processo e leva à C04 dele.
 */

/**
 * As abas da fila (`ABAS_DE_FINANCIAMENTO`, na API) das etapas que oferecem `CADASTRAR_SIMULACAO` na
 * C02 (`ACOES_DA_ETAPA`, em `api/src/hub/repositories/DrizzleLeiturasDoCorrespondente.ts`): depois do
 * crédito aprovado e antes do aceite do cliente. Desde a task 65 é uma aba só: a "Simulação" junta o
 * crédito aprovado e a simulação, e os documentos recebidos esperam a análise de crédito. A aba filtra pela etapa do processo, então todo processo lido dela aceita
 * simulação, inclusive o que a fila mostra como `AGUARDANDO_TROCA` (troca de unidade pendente): a C02
 * oferece a simulação e a API a registra, e a troca nem se aprova com o processo vivo.
 */
export const ABAS_QUE_ACEITAM_SIMULACAO = ['SIMULACAO'] as const
export type AbaQueAceitaSimulacao = (typeof ABAS_QUE_ACEITAM_SIMULACAO)[number]

/** A leitura de uma aba da fila (`GET /hub/admin/financiamentos?etapa=`). */
export function caminhoDaFila(aba: AbaQueAceitaSimulacao): string {
	return `/hub/admin/financiamentos?etapa=${aba}`
}

export interface ProcessoParaEscolher {
	id: string
	cliente: string
	unidade: string
	etapa: string
}

/** O pedaço de uma aba da fila (FilaDeProcessosOutputSchema) que o diálogo usa. */
export interface FilaDaAba {
	aba: AbaQueAceitaSimulacao
	contagem: Partial<Record<string, number>>
	processos: ProcessoParaEscolher[]
}

/**
 * As opções do diálogo, por nome do cliente, e quantos processos ficaram de fora: a fila traz até 50
 * linhas por aba, e a contagem da aba diz quantos há. Quem não coube tem de ser avisado, senão o
 * processo some da escolha sem ninguém saber por quê.
 */
export function processosParaSimular(abas: readonly FilaDaAba[]): {
	opcoes: { valor: string; rotulo: string }[]
	deFora: number
} {
	const opcoes = abas
		.flatMap(a => a.processos)
		.sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))
		.map(p => ({ valor: p.id, rotulo: `${p.cliente} · ${p.unidade}` }))
	const deFora = abas.reduce(
		(soma, a) => soma + Math.max(0, (a.contagem[a.aba] ?? 0) - a.processos.length),
		0,
	)
	return { opcoes, deFora }
}

/** A C04 do processo escolhido. */
export function destinoDaSimulacao(processoId: string): string {
	return `/dwhub/financiamentos/${processoId}/simulacao`
}

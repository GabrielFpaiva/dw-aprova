/**
 * O "Nova simulação" do verde da navbar do correspondente (C01, A03, A07). A simulação é sempre de um
 * processo, então o botão abre um diálogo que escolhe o processo e leva à C04 dele.
 */

/**
 * As etapas em que o processo aceita simulação, as mesmas que oferecem `CADASTRAR_SIMULACAO` na C02
 * (`ACOES_DA_ETAPA`, em `api/src/hub/repositories/DrizzleLeiturasDoCorrespondente.ts`): antes do
 * aceite do cliente. Troca de unidade pendente (`AGUARDANDO_TROCA`, só da leitura da fila) não entra.
 */
const ETAPAS_QUE_ACEITAM_SIMULACAO: ReadonlySet<string> = new Set(['DOCUMENTOS_RECEBIDOS', 'SIMULACAO'])

export interface ProcessoParaEscolher {
	id: string
	cliente: string
	unidade: string
	etapa: string
}

/** As opções do diálogo: os processos que aceitam simulação, por nome do cliente. */
export function processosParaSimular(
	processos: readonly ProcessoParaEscolher[],
): { valor: string; rotulo: string }[] {
	return processos
		.filter(p => ETAPAS_QUE_ACEITAM_SIMULACAO.has(p.etapa))
		.sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))
		.map(p => ({ valor: p.id, rotulo: `${p.cliente} · ${p.unidade}` }))
}

/** A C04 do processo escolhido. */
export function destinoDaSimulacao(processoId: string): string {
	return `/dwhub/financiamentos/${processoId}/simulacao`
}

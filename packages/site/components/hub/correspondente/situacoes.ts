import { seloDesconhecido } from '../etapas'
import type { TomSelo } from '../Selo'

/**
 * Onde um processo está na fila do correspondente (C01) e o que ele faz a seguir. A API decide
 * as duas coisas a partir da `EtapaProcesso` — ver docs/superpowers/specs/2026-09-22-hub-
 * correspondente-design.md. `SIMULADO` é o selo que o pen desenha e a API ainda não emite.
 */
export type SituacaoNaFila =
	/** Documentos recebidos: a análise de crédito espera (task 65). */
	| 'ANALISAR_CREDITO'
	| 'SIMULAR'
	| 'AGUARDANDO_ASSINATURA'
	| 'ENVIAR'
	| 'SIMULADO'
	| 'EM_ANALISE'
	| 'INCONFORME'

export const SITUACAO_NA_FILA: Record<SituacaoNaFila, { rotulo: string; tom: TomSelo }> = {
	ANALISAR_CREDITO: { rotulo: 'Analisar crédito', tom: 'warn' },
	SIMULAR: { rotulo: 'Simular', tom: 'warn' },
	AGUARDANDO_ASSINATURA: { rotulo: 'Aguardando assinatura', tom: 'info' },
	ENVIAR: { rotulo: 'Enviar ao banco', tom: 'warn' },
	SIMULADO: { rotulo: 'Simulado', tom: 'info' },
	EM_ANALISE: { rotulo: 'Em análise', tom: 'info' },
	INCONFORME: { rotulo: 'Não conforme', tom: 'danger' },
}

/** `SITUACAO_NA_FILA` com o fallback neutro: a situação nova da API não derruba a C01 de antes. */
export function situacaoNaFila(situacao: string): { rotulo: string; tom: TomSelo } {
	return SITUACAO_NA_FILA[situacao as SituacaoNaFila] ?? seloDesconhecido(situacao)
}

export type AcaoNaFila = 'CADASTRAR_SIMULACAO' | 'REGISTRAR_ENVIO' | 'REGISTRAR_CONFORMIDADE' | 'ABRIR'

export const ACAO_NA_FILA: Record<AcaoNaFila, string> = {
	CADASTRAR_SIMULACAO: 'Cadastrar simulação',
	REGISTRAR_ENVIO: 'Registrar envio',
	REGISTRAR_CONFORMIDADE: 'Registrar conformidade',
	ABRIR: 'Abrir processo',
}

/** A ação da linha; a que o site não conhece abre o processo, que é o que toda linha faz. */
export const acaoNaFila = (acao: string): string => ACAO_NA_FILA[acao as AcaoNaFila] ?? ACAO_NA_FILA.ABRIR

import type { TomSelo } from '../Selo'

/**
 * Onde um processo está na fila do correspondente (C01) e o que ele faz a seguir. A API decide
 * as duas coisas a partir da `EtapaProcesso` — ver docs/superpowers/specs/2026-09-22-hub-
 * correspondente-design.md. `SIMULADO` é o selo que o pen desenha e a API ainda não emite.
 */
export type SituacaoNaFila =
	| 'SIMULAR'
	| 'ENVIAR'
	| 'SIMULADO'
	| 'EM_ANALISE'
	| 'PENDENCIA'
	| 'APROVADO'
	| 'CONTRATO_EMITIDO'

export const SITUACAO_NA_FILA: Record<SituacaoNaFila, { rotulo: string; tom: TomSelo }> = {
	SIMULAR: { rotulo: 'Simular', tom: 'warn' },
	ENVIAR: { rotulo: 'Enviar à Caixa', tom: 'warn' },
	SIMULADO: { rotulo: 'Simulado', tom: 'info' },
	EM_ANALISE: { rotulo: 'Em análise', tom: 'info' },
	PENDENCIA: { rotulo: 'Pendência', tom: 'danger' },
	APROVADO: { rotulo: 'Aprovado', tom: 'green' },
	CONTRATO_EMITIDO: { rotulo: 'Contrato emitido', tom: 'green' },
}

export type AcaoNaFila = 'CADASTRAR_SIMULACAO' | 'REGISTRAR_ENVIO' | 'REGISTRAR_RETORNO' | 'ABRIR'

export const ACAO_NA_FILA: Record<AcaoNaFila, string> = {
	CADASTRAR_SIMULACAO: 'Cadastrar simulação',
	REGISTRAR_ENVIO: 'Registrar envio',
	REGISTRAR_RETORNO: 'Registrar retorno',
	ABRIR: 'Abrir processo',
}

import type Anthropic from '@anthropic-ai/sdk'

/** O prompt em dois blocos: as regras, iguais em toda conversa (vão ao cache), e a situação desta conversa. */
export interface SistemaDaDuda {
	regras: string
	situacao: string
}

export interface PedidoAoLlm {
	sistema: SistemaDaDuda
	historico: Anthropic.Beta.BetaMessageParam[]
	ferramentas: Anthropic.Beta.BetaTool[]
	/** Proíbe o uso sem tirar as definições: o histórico tem `tool_use`, e o cache começa por elas. */
	semFerramenta?: boolean
}

/**
 * A porta da IA: uma volta do laço. Devolve a resposta inteira, com os blocos de thinking, que voltam sem mudança na volta
 * seguinte. Falha sempre como `FALHA_DA_IA`, com o motivo (`MotivoDaFalhaDaIa`).
 */
export abstract class Llm {
	abstract turno(pedido: PedidoAoLlm): Promise<Anthropic.Beta.BetaMessage>
}

/** `recusa`: o modelo recusou (`stop_reason: refusal`) e o fallback não resolveu. */
export type MotivoDaFalhaDaIa = 'sem_credito' | 'chave_invalida' | 'pedido_recusado' | 'fora_do_ar' | 'recusa'

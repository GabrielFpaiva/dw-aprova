import type Anthropic from '@anthropic-ai/sdk'
import type { ApplicationErrors } from '@atendimento/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { Llm, type MotivoDaFalhaDaIa, type PedidoAoLlm } from './Llm'

/** `antes` roda no meio da chamada: é o que acontece enquanto a IA pensa (a equipe entra, a pessoa escreve de novo). */
export type VoltaDoMock = (
	| { texto?: string; ferramentas?: { nome: string; entrada: unknown }[] }
	| { falha: MotivoDaFalhaDaIa }
) & { antes?: () => Promise<unknown> }

/** A IA de roteiro: cada chamada devolve a próxima volta. Sem roteiro, responde "Oi!". Guarda os pedidos. */
@injectable()
export class MockLlm extends Llm {
	pedidos: PedidoAoLlm[] = []
	private voltas: VoltaDoMock[] = []

	roteiro(...voltas: VoltaDoMock[]): void {
		this.voltas = voltas
	}

	limpar(): void {
		this.pedidos = []
		this.voltas = []
	}

	async turno(pedido: PedidoAoLlm): Promise<Anthropic.Beta.BetaMessage> {
		// cópia: o laço acrescenta ao histórico depois
		this.pedidos.push(structuredClone(pedido))
		const volta: VoltaDoMock = this.voltas.shift() ?? { texto: 'Oi!' }
		await volta.antes?.()
		if ('falha' in volta) throw new BaseError<ApplicationErrors>('FALHA_DA_IA', { motivo: volta.falha })
		const usos = (volta.ferramentas ?? []).map((f, i) => ({
			type: 'tool_use' as const,
			id: `toolu_${this.pedidos.length}_${i}`,
			name: f.nome,
			input: f.entrada,
		}))
		return {
			id: `msg_${this.pedidos.length}`,
			type: 'message',
			role: 'assistant',
			model: 'mock',
			content: [
				...(volta.texto ? [{ type: 'text' as const, text: volta.texto, citations: null }] : []),
				...usos,
			],
			stop_reason: usos.length ? 'tool_use' : 'end_turn',
			stop_sequence: null,
		} as unknown as Anthropic.Beta.BetaMessage
	}
}

import Anthropic from '@anthropic-ai/sdk'
import type { ApplicationErrors } from '@atendimento/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { Llm, type MotivoDaFalhaDaIa, type PedidoAoLlm } from './Llm'

/** D-23 (decisão do Gabriel, 04/12). `ATENDIMENTO_MODELO` troca sem mexer no código. */
export const MODELO_PADRAO = 'claude-sonnet-5-5'

const falha = (motivo: MotivoDaFalhaDaIa, status?: number): never => {
	throw new BaseError<ApplicationErrors>('FALHA_DA_IA', { motivo, ...(status ? { status } : {}) })
}

/**
 * Claude pela Messages API (beta, por causa do `fallbacks`). Thinking adaptativo, que é o padrão e serve a qualquer modelo do
 * `ATENDIMENTO_MODELO`, com effort `low`, o ponto de partida para chat no Sonnet 5.5. A chave e o modelo são lidos a cada
 * chamada: a API sobe sem eles. Nem a chave nem a conversa entram no erro.
 */
@injectable()
export class ClaudeLlm extends Llm {
	/** As repetições do SDK (429, 5xx, rede), com espera crescente. */
	protected tentativas = 2

	async turno({
		sistema,
		historico,
		ferramentas,
		semFerramenta,
	}: PedidoAoLlm): Promise<Anthropic.Beta.BetaMessage> {
		if (!process.env.ANTHROPIC_API_KEY) return falha('chave_invalida')
		const cliente = new Anthropic({ timeout: 60_000, maxRetries: this.tentativas })

		const resposta = await cliente.beta.messages
			.create({
				model: process.env.ATENDIMENTO_MODELO || MODELO_PADRAO,
				// conta o thinking e a resposta; a mensagem do Direct é curta, o teto só segura o desembestado
				max_tokens: 16_000,
				output_config: { effort: 'low' },
				// recusa de segurança roda de novo noutro modelo, dentro da mesma chamada
				betas: ['server-side-fallback-2026-07-01'],
				fallbacks: 'default',
				system: [
					{ type: 'text', text: sistema.regras, cache_control: { type: 'ephemeral' } },
					{ type: 'text', text: sistema.situacao },
				],
				tools: ferramentas,
				...(semFerramenta ? { tool_choice: { type: 'none' as const } } : {}),
				messages: historico,
			})
			.catch((erro: unknown) => falha(...motivoDe(erro)))

		if (resposta.stop_reason === 'refusal') return falha('recusa')
		return resposta
	}
}

/**
 * 401/403: chave. Saldo ou limite de gasto: crédito (um 400 sem classe própria, por isso a mensagem, como na Larissa).
 * Passageiro (rede, prazo, 408, 409, 429, 5xx): fora do ar. Outro 4xx não passa sozinho: alguém mexe na configuração.
 */
function motivoDe(erro: unknown): [MotivoDaFalhaDaIa, number?] {
	if (!(erro instanceof Anthropic.APIError)) return ['fora_do_ar']
	const { status } = erro
	if (erro instanceof Anthropic.AuthenticationError || erro instanceof Anthropic.PermissionDeniedError)
		return ['chave_invalida', status]
	if (/credit balance|usage limits/i.test(erro.message)) return ['sem_credito', status]
	if (
		erro instanceof Anthropic.APIConnectionError ||
		erro instanceof Anthropic.RateLimitError ||
		erro instanceof Anthropic.InternalServerError ||
		status === 408 ||
		status === 409 ||
		status === undefined
	)
		return ['fora_do_ar', status]
	return ['pedido_recusado', status]
}

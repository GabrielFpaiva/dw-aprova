import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { ClaudeLlm } from './ClaudeLlm'
import type { PedidoAoLlm } from './Llm'

const RESPOSTA = {
	id: 'msg_1',
	type: 'message',
	role: 'assistant',
	model: 'claude-sonnet-5-5',
	content: [{ type: 'text', text: 'Oi! Sou a Duda.' }],
	stop_reason: 'end_turn',
	stop_sequence: null,
	usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
}

const pedido: PedidoAoLlm = {
	sistema: { regras: 'REGRAS', situacao: 'SITUACAO' },
	historico: [{ role: 'user', content: 'oi' }],
	ferramentas: [{ name: 'listar_imoveis', input_schema: { type: 'object', properties: {} } }],
}

const respostaHttp = (status: number, corpo: unknown) =>
	new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })

describe('ClaudeLlm', () => {
	let fetchFalso: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>

	beforeEach(() => {
		process.env.ANTHROPIC_API_KEY = 'sk-ant-teste'
		fetchFalso = spyOn(globalThis, 'fetch')
		responderCom(async () => respostaHttp(200, RESPOSTA))
	})

	afterEach(() => {
		fetchFalso.mockRestore()
		delete process.env.ANTHROPIC_API_KEY
		delete process.env.ATENDIMENTO_MODELO
	})

	const responderCom = (fn: () => Promise<Response>) =>
		fetchFalso.mockImplementation(fn as unknown as typeof fetch)
	const corpoEnviado = () => {
		const [, init] = fetchFalso.mock.calls[0] ?? []
		return JSON.parse(String(init?.body))
	}
	// sem as repetições do SDK, que esperam entre uma e outra
	class SemRepetir extends ClaudeLlm {
		protected override tentativas = 0
	}
	const motivo = async () =>
		((await erroDe(new SemRepetir().turno(pedido))) as unknown as { details: { motivo: string } }).details
			.motivo

	it('pede ao Sonnet 5.5 por padrão (D-23), effort low, fallback padrão e as regras em cache', async () => {
		const resposta = await new ClaudeLlm().turno(pedido)

		expect(resposta.content).toEqual(RESPOSTA.content as typeof resposta.content)
		const corpo = corpoEnviado()
		expect(corpo.model).toBe('claude-sonnet-5-5')
		expect(corpo.output_config).toEqual({ effort: 'low' })
		expect(corpo.thinking).toBeUndefined()
		expect(corpo.fallbacks).toBe('default')
		expect(corpo.system).toEqual([
			{ type: 'text', text: 'REGRAS', cache_control: { type: 'ephemeral' } },
			{ type: 'text', text: 'SITUACAO' },
		])
		expect(corpo.messages).toEqual(pedido.historico)
		expect(corpo.tools).toEqual(pedido.ferramentas)
		const [, init] = fetchFalso.mock.calls[0] ?? []
		expect(new Headers(init?.headers).get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
	})

	it('sem ferramenta: as definições ficam, e o tool_choice proíbe o uso', async () => {
		await new ClaudeLlm().turno({ ...pedido, semFerramenta: true })
		expect(corpoEnviado().tool_choice).toEqual({ type: 'none' })
		expect(corpoEnviado().tools).toEqual(pedido.ferramentas)
	})

	it('o ATENDIMENTO_MODELO troca o modelo sem mexer no código', async () => {
		process.env.ATENDIMENTO_MODELO = 'claude-opus-5-5'
		await new ClaudeLlm().turno(pedido)
		expect(corpoEnviado().model).toBe('claude-opus-5-5')
	})

	it('sem chave, falha sem ir à rede', async () => {
		delete process.env.ANTHROPIC_API_KEY
		expect(await motivo()).toBe('chave_invalida')
		expect(fetchFalso).not.toHaveBeenCalled()
	})

	it('classifica a falha da API pelo tipo do erro', async () => {
		const erro =
			(status: number, message = 'x') =>
			async () =>
				respostaHttp(status, { type: 'error', error: { type: 'x', message } })

		responderCom(erro(401))
		expect(await motivo()).toBe('chave_invalida')
		responderCom(erro(400, 'Your credit balance is too low to access the Anthropic API.'))
		expect(await motivo()).toBe('sem_credito')
		responderCom(erro(400, 'model not found'))
		expect(await motivo()).toBe('pedido_recusado')
		responderCom(erro(529))
		expect(await motivo()).toBe('fora_do_ar')
		responderCom(async () => {
			throw new TypeError('fetch failed')
		})
		expect(await motivo()).toBe('fora_do_ar')
	})

	it('a recusa do modelo é falha, para cair no texto fixo', async () => {
		responderCom(async () => respostaHttp(200, { ...RESPOSTA, content: [], stop_reason: 'refusal' }))
		expect(await motivo()).toBe('recusa')
	})

	it('o erro não leva a chave nem a conversa', async () => {
		responderCom(async () => respostaHttp(400, { type: 'error', error: { type: 'x', message: 'bad oi' } }))
		const erro = await erroDe(new SemRepetir().turno(pedido))
		expect(JSON.stringify(erro)).not.toContain('sk-ant-teste')
		expect(JSON.stringify((erro as { details?: unknown }).details)).not.toContain('oi')
	})
})

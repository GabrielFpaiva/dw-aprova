import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth/Papel'
import { caminhoNoHub, emailDaNotificacao, emailDoResumo } from './email'

const ID = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

/**
 * Anexo B, item 7: todo e-mail levava a `/dwhub/notificacoes`, que não existe (404). O link vai à tela
 * da entidade quando o papel de quem recebe a abre, e ao início do Hub no resto.
 */
describe('o link do e-mail de notificação', () => {
	const hubUrl = process.env.HUB_URL

	beforeEach(() => {
		process.env.HUB_URL = 'https://dwaprova.com.br'
	})

	afterEach(() => {
		if (hubUrl === undefined) delete process.env.HUB_URL
		else process.env.HUB_URL = hubUrl
	})

	it('leva à tela da entidade que o papel de quem recebe abre', () => {
		const alvo = (entidade: string) => ({ entidade, entidadeId: ID, clienteId: CLIENTE })

		expect(caminhoNoHub(alvo('negociacao'), Papel.CORRETOR)).toBe(`/dwhub/negociacoes/${ID}`)
		expect(caminhoNoHub(alvo('negociacao'), Papel.DONO)).toBe(`/dwhub/negociacoes/${ID}`)
		expect(caminhoNoHub(alvo('cliente'), Papel.CORRETOR)).toBe(`/dwhub/clientes/${ID}`)
		expect(caminhoNoHub(alvo('cliente'), Papel.DONO)).toBe(`/dwhub/clientes/${ID}`)
		expect(caminhoNoHub(alvo('processo_caixa'), Papel.CORRESPONDENTE)).toBe(`/dwhub/financiamentos/${ID}`)
		expect(caminhoNoHub(alvo('documento'), Papel.CORRESPONDENTE)).toBe(`/dwhub/documentos/${ID}`)
		expect(caminhoNoHub(alvo('documento'), Papel.CORRETOR)).toBe(`/dwhub/clientes/${CLIENTE}/documentos`)
	})

	it('vai ao início do Hub quando a tela da entidade não é do papel, ou não existe', () => {
		expect(
			caminhoNoHub({ entidade: 'processo_caixa', entidadeId: ID, clienteId: null }, Papel.CORRETOR),
		).toBe('/dwhub')
		expect(caminhoNoHub({ entidade: 'cliente', entidadeId: ID, clienteId: ID }, Papel.CORRESPONDENTE)).toBe(
			'/dwhub',
		)
		expect(caminhoNoHub({ entidade: 'documento', entidadeId: ID, clienteId: null }, Papel.CORRETOR)).toBe(
			'/dwhub',
		)
		expect(caminhoNoHub({ entidade: 'solicitacao', entidadeId: ID, clienteId: CLIENTE }, Papel.DONO)).toBe(
			'/dwhub',
		)
	})

	it('a notificação leva à tela, sem prometer a central', () => {
		const { html } = emailDaNotificacao('corretor@dw.com', 'Nova pendência', `/dwhub/negociacoes/${ID}`)

		expect(html).toContain(`href="https://dwaprova.com.br/dwhub/negociacoes/${ID}"`)
		expect(html).not.toContain('/dwhub/notificacoes')
		expect(html.toLowerCase()).not.toContain('central')
	})

	it('o resumo do dia leva ao início do Hub, sem prometer a central', () => {
		const { html } = emailDoResumo('corretor@dw.com', ['Nova pendência'])

		expect(html).toContain('href="https://dwaprova.com.br/dwhub"')
		expect(html).not.toContain('/dwhub/notificacoes')
		expect(html.toLowerCase()).not.toContain('central')
	})
})

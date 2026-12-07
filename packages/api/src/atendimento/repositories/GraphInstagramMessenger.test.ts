import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { GraphInstagramMessenger } from './GraphInstagramMessenger'

const CONTA = '17841400000000000'

describe('GraphInstagramMessenger', () => {
	let fetchFalso: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>
	let log: ReturnType<typeof spyOn<typeof console, 'error'>>

	beforeEach(() => {
		log = spyOn(console, 'error').mockImplementation(() => {})
		process.env.INSTAGRAM_TOKEN = 'token-de-teste'
		process.env.INSTAGRAM_ACCOUNT_ID = CONTA
		fetchFalso = spyOn(globalThis, 'fetch').mockResolvedValue(
			Response.json({ recipient_id: '1784', message_id: 'mid.enviado' }),
		)
	})

	afterEach(() => {
		fetchFalso.mockRestore()
		log.mockRestore()
		delete process.env.INSTAGRAM_TOKEN
		delete process.env.INSTAGRAM_ACCOUNT_ID
	})

	it('manda pela conta da DW no Graph do login unificado (v27.0) e devolve o message_id', async () => {
		expect(await new GraphInstagramMessenger().send('1784', 'Olá!')).toBe('mid.enviado')

		const [url, pedido] = fetchFalso.mock.calls[0] ?? []
		expect(url).toBe(`https://graph.facebook.com/v27.0/${CONTA}/messages`)
		expect(pedido?.method).toBe('POST')
		expect(new Headers(pedido?.headers).get('authorization')).toBe('Bearer token-de-teste')
		expect(JSON.parse(String(pedido?.body))).toEqual({ recipient: { id: '1784' }, message: { text: 'Olá!' } })
		expect(pedido?.signal).toBeInstanceOf(AbortSignal)
	})

	it('recusa mais de 1000 bytes sem ir à rede', async () => {
		const erro = await erroDe(new GraphInstagramMessenger().send('1784', 'é'.repeat(501)))
		expect(erro.code).toBe('FALHA_NO_ENVIO')
		expect(fetchFalso).not.toHaveBeenCalled()
	})

	it('sem token, falha na hora de enviar, e não ao subir', async () => {
		delete process.env.INSTAGRAM_TOKEN
		const messenger = new GraphInstagramMessenger()
		expect((await erroDe(messenger.send('1784', 'oi'))).code).toBe('FALHA_NO_ENVIO')
		expect(fetchFalso).not.toHaveBeenCalled()
	})

	it.each([undefined, ''])(
		'sem o id da conta (%p), recusa na hora de enviar, e não ao subir',
		async valor => {
			if (valor === undefined) delete process.env.INSTAGRAM_ACCOUNT_ID
			else process.env.INSTAGRAM_ACCOUNT_ID = valor
			const erro = await erroDe(new GraphInstagramMessenger().send('1784', 'oi'))
			expect(erro).toMatchObject({
				code: 'FALHA_NO_ENVIO',
				details: { motivo: 'INSTAGRAM_ACCOUNT_ID ausente', recusada: true },
			})
			expect(fetchFalso).not.toHaveBeenCalled()
		},
	)

	// o id vai na URL; e quem trocar as variáveis no painel pode colar o token aqui, então o valor não vai ao erro
	it.each(['me', '../me', '1784/x', '1784?a=1', ' 1784', '1784\n', '१७८४', 'IGAAtoken-colado'])(
		'id da conta que não é só dígito (%p): recusa sem ir à rede e sem repetir o valor',
		async valor => {
			process.env.INSTAGRAM_ACCOUNT_ID = valor
			const erro = await erroDe(new GraphInstagramMessenger().send('1785', 'oi'))
			expect(erro).toMatchObject({ code: 'FALHA_NO_ENVIO' })
			expect((erro as unknown as { details: unknown }).details).toEqual({
				motivo: 'INSTAGRAM_ACCOUNT_ID não é só dígito',
				recusada: true,
			})
			expect(fetchFalso).not.toHaveBeenCalled()
		},
	)

	it('a recusa da Meta vira FALHA_NO_ENVIO, sem o token e sem o texto', async () => {
		fetchFalso.mockResolvedValue(Response.json({ error: { message: 'x' } }, { status: 400 }))
		const erro = await erroDe(new GraphInstagramMessenger().send('1784', 'texto secreto'))
		expect(erro.code).toBe('FALHA_NO_ENVIO')
		expect(JSON.stringify(erro)).not.toContain('token-de-teste')
		expect(JSON.stringify(erro)).not.toContain('texto secreto')
	})

	it('o log diz por que não saiu, sem token, id da conta, contato nem texto', async () => {
		const logado = async () => {
			log.mockClear()
			await erroDe(new GraphInstagramMessenger().send('99887766', 'texto secreto'))
			return log.mock.calls.flat().join('\n')
		}
		fetchFalso.mockResolvedValue(Response.json({ error: { message: 'texto secreto' } }, { status: 403 }))
		const daMeta = await logado()
		expect(daMeta).toContain('403')
		for (const proibido of ['token-de-teste', CONTA, '99887766', 'texto secreto'])
			expect(daMeta).not.toContain(proibido)

		process.env.INSTAGRAM_ACCOUNT_ID = 'IGAAtoken-colado'
		expect(await logado()).toContain('INSTAGRAM_ACCOUNT_ID não é só dígito')
		expect(await logado()).not.toContain('IGAAtoken-colado')
		delete process.env.INSTAGRAM_ACCOUNT_ID
		expect(await logado()).toContain('INSTAGRAM_ACCOUNT_ID ausente')
	})

	it('a resposta sem message_id é falha', async () => {
		fetchFalso.mockResolvedValue(Response.json({ recipient_id: '1784' }))
		expect((await erroDe(new GraphInstagramMessenger().send('1784', 'oi'))).code).toBe('FALHA_NO_ENVIO')
	})

	it('diz quando a Meta recusou com certeza: 4xx e falta de token, não 5xx nem rede', async () => {
		const recusada = async () =>
			(
				(await erroDe(new GraphInstagramMessenger().send('1784', 'oi'))) as unknown as {
					details: { recusada?: true }
				}
			).details.recusada ?? false

		fetchFalso.mockResolvedValue(Response.json({}, { status: 400 }))
		expect(await recusada()).toBe(true)
		fetchFalso.mockResolvedValue(Response.json({}, { status: 503 }))
		expect(await recusada()).toBe(false)
		fetchFalso.mockRejectedValue(new TypeError('rede'))
		expect(await recusada()).toBe(false)
		delete process.env.INSTAGRAM_TOKEN
		expect(await recusada()).toBe(true)
	})

	describe('perfil', () => {
		it('pede só nome e @ ao Graph, com o token', async () => {
			fetchFalso.mockResolvedValue(Response.json({ name: 'Carla Mendes', username: 'carla.m', id: '1784' }))
			expect(await new GraphInstagramMessenger().perfil('1784')).toEqual({
				nome: 'Carla Mendes',
				username: 'carla.m',
			})
			const [url, pedido] = fetchFalso.mock.calls[0] ?? []
			expect(url).toBe('https://graph.facebook.com/v27.0/1784?fields=name,username')
			expect(new Headers(pedido?.headers).get('authorization')).toBe('Bearer token-de-teste')
		})

		it('qualquer falha (bloqueou a DW, rede, sem token) é nulo, sem lançar', async () => {
			fetchFalso.mockResolvedValue(Response.json({ error: { message: 'x' } }, { status: 400 }))
			expect(await new GraphInstagramMessenger().perfil('1784')).toBeNull()
			fetchFalso.mockRejectedValue(new TypeError('rede'))
			expect(await new GraphInstagramMessenger().perfil('1784')).toBeNull()
			delete process.env.INSTAGRAM_TOKEN
			expect(await new GraphInstagramMessenger().perfil('1784')).toBeNull()
		})

		it('o id vai codificado na URL', async () => {
			fetchFalso.mockResolvedValue(Response.json({ name: 'x' }))
			await new GraphInstagramMessenger().perfil('../me')
			expect(fetchFalso.mock.calls[0]?.[0]).toBe(
				'https://graph.facebook.com/v27.0/..%2Fme?fields=name,username',
			)
		})
	})
})

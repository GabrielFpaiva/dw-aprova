import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { Handler } from '@shared/types/Handler'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { createMiddleware } from 'hono/factory'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { createApp } from './App'
import type { HonoEnv } from './HonoEnv'

const Nada = z.object({})
const Ok = z.object({ ok: z.boolean() })

@injectable()
class NuncaChega extends Handler<typeof Nada, typeof Ok> {
	readonly name = 'nunca_chega'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Nada
	readonly outputSchema = Ok
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		return { ok: true }
	}
}

function erroDoPostgres(mensagem: string, code: string): Error {
	return Object.assign(new Error(mensagem), { name: 'error', code, severity: 'ERROR' })
}

/** A falha de banco como o Drizzle a lança: a mensagem leva os parâmetros, e a causa ecoa o valor. */
const falhaNoBanco = () =>
	new DrizzleQueryError(
		'select "papel" from "usuario" where "email" = $1',
		['maria.silva@exemplo.com', '52998224725'],
		erroDoPostgres('invalid input syntax for type uuid: "Maria da Silva"', '22P02'),
	)

/** Um middleware de rota (como o rate limit) que quebra antes do usecase, com o dado da pessoa na causa. */
const middlewareQueQuebra = createMiddleware<HonoEnv>(async () => {
	throw new Error('o limite não respondeu', {
		cause: new Error('cliente 529.982.247-25, maria.silva@exemplo.com'),
	})
})

const ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

/**
 * Task 49: o que não passa pelo `Router` (middleware, `/version`) cai no `onError` do App, que fazia
 * `console.error(error)`: o objeto inteiro, com os `params` da query, o valor que o `pg` ecoa e a
 * causa crua, no log do Render. Agora passa pelo mesmo filtro do `Router`.
 */
describe('createApp · log do erro que não passa pelo Router', () => {
	let logs: unknown[][]
	let espiao: ReturnType<typeof spyOn>

	beforeEach(() => {
		logs = []
		espiao = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
			logs.push(args)
		})
	})

	afterEach(() => {
		espiao.mockRestore()
	})

	const texto = () => logs.map(args => args.map(a => String(a)).join(' ')).join('\n')

	const app = () =>
		createApp([rota => rota.get('/coisas/:id', NuncaChega, { middlewares: [middlewareQueQuebra] })], {
			versao: async () => {
				throw falhaNoBanco()
			},
		})

	it('responde 500 ERRO_INESPERADO, como antes', async () => {
		const resposta = await app().request(`/coisas/${ID}`)

		expect(resposta.status).toBe(500)
		expect(await resposta.json()).toEqual({ error: 'ERRO_INESPERADO' })
	})

	it('loga uma vez, com o método, o código e a stack, marcado como fora do Router', async () => {
		await app().request(`/coisas/${ID}`, { method: 'GET' })

		expect(logs).toHaveLength(1)
		expect(texto()).toContain('[api] 500 GET')
		expect(texto()).toContain('(fora do Router)')
		expect(texto()).toContain('ERRO_INESPERADO')
		expect(texto()).toContain('o limite não respondeu')
		expect(texto()).toMatch(/at .*App\.test\.ts/)
	})

	it('não leva o caminho com o id de verdade', async () => {
		await app().request(`/coisas/${ID}`)

		expect(texto()).not.toContain(ID)
	})

	it('a causa entra sem o CPF nem o e-mail', async () => {
		await app().request(`/coisas/${ID}`)

		expect(texto()).toContain('causa:')
		expect(texto()).not.toContain('529.982.247-25')
		expect(texto()).not.toContain('maria.silva@exemplo.com')
	})

	it('a falha de banco entra sem os parâmetros da query nem o valor que o Postgres ecoa', async () => {
		const resposta = await app().request('/version')

		expect(resposta.status).toBe(500)
		expect(texto()).toContain('select "papel" from "usuario"')
		expect(texto()).toContain('22P02')
		expect(texto()).not.toContain('maria.silva@exemplo.com')
		expect(texto()).not.toContain('52998224725')
		expect(texto()).not.toContain('Maria da Silva')
	})
})

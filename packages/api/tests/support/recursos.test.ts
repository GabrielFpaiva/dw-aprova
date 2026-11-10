import { afterAll, describe, expect, it } from 'bun:test'
import { escolher, sondarSupabase } from './recursos'

type Chamada = { metodo: 'describe.skip' | 'it.skip' | 'describe' | 'it'; args: unknown[] }

/** Falsos no lugar de describe/it do bun: o 1.4.3 não deixa espiar `describe.skip`/`it.skip`. */
function criarBase() {
	const chamadas: Chamada[] = []
	const registrar =
		(metodo: Chamada['metodo']) =>
		(...args: unknown[]) => {
			chamadas.push({ metodo, args })
		}
	const baseDescribe = Object.assign(registrar('describe'), { skip: registrar('describe.skip') })
	const baseIt = Object.assign(registrar('it'), { skip: registrar('it.skip') })
	const base = { describe: baseDescribe, it: baseIt } as unknown as {
		describe: typeof describe
		it: typeof it
	}
	return { base, chamadas }
}

const CAMINHO = 'C:/repo/packages/api/src/x.test.ts'
const corpo = () => {}

describe('escolher', () => {
	it('sem nada faltando devolve a base como veio, com ou sem CI', () => {
		const { base } = criarBase()
		expect(escolher(undefined, CAMINHO, undefined, base)).toBe(base)
		expect(escolher(undefined, CAMINHO, 'true', base)).toBe(base)
	})

	it('com algo faltando e sem CI, pula com o título que diz o recurso e repassa os outros argumentos', () => {
		const { base, chamadas } = criarBase()
		const avisos: string[] = []
		const escolhido = escolher('pg_cron', `${CAMINHO}#titulo`, undefined, base, linha => avisos.push(linha))

		escolhido.describe('agendamento', corpo)
		escolhido.it('roda a rotina', corpo, 90_000)

		expect(chamadas).toEqual([
			{ metodo: 'describe.skip', args: ['agendamento · pulado (falta pg_cron)', corpo] },
			{ metodo: 'it.skip', args: ['roda a rotina · pulado (falta pg_cron)', corpo, 90_000] },
		])
	})

	it('CI vazio conta como fora do CI', () => {
		const { base, chamadas } = criarBase()
		const escolhido = escolher('schema auth', `${CAMINHO}#vazio`, '', base, () => {})
		escolhido.it('x', corpo)
		expect(chamadas[0]?.metodo).toBe('it.skip')
	})

	it('avisa uma vez por caminho, mesmo com dois it pulados', () => {
		const { base } = criarBase()
		const avisos: string[] = []
		const caminho = `${CAMINHO}#aviso`
		const escolhido = escolher('Supabase local', caminho, undefined, base, linha => avisos.push(linha))

		escolhido.it('a', corpo)
		escolhido.it('b', corpo)
		escolhido.describe('c', corpo)

		expect(avisos).toEqual([`PULADO (falta Supabase local): ${caminho}`])
	})

	it('com algo faltando e CI preenchido, lança em vez de pular', () => {
		const { base } = criarBase()
		expect(() => escolher('schema auth', CAMINHO, 'true', base, () => {})).toThrow(
			new Error(`O CI precisa de schema auth (${CAMINHO}): o teste não pode ser pulado aqui.`),
		)
	})
})

describe('sondarSupabase', () => {
	const servidores: Array<{ stop: (fechar?: boolean) => unknown }> = []
	afterAll(() => {
		for (const servidor of servidores) servidor.stop(true)
	})

	/** Porta 0: o sistema escolhe uma livre. Nunca a 54321, que outros agentes sondam. */
	function subir(responder: (url: URL, req: Request) => Response) {
		const servidor = Bun.serve({ port: 0, fetch: req => responder(new URL(req.url), req) })
		servidores.push(servidor)
		return `http://127.0.0.1:${servidor.port}`
	}

	it('o Supabase de outro projeto, que responde 404 em tudo, não conta', async () => {
		const base = subir(() => new Response('nada aqui', { status: 404 }))
		expect(await sondarSupabase(base, 'documentos', 'chave')).toBe(false)
	})

	it('conta só com 200 no bucket deste projeto, e manda a chave nos dois cabeçalhos', async () => {
		let recebido: { auth: string | null; apikey: string | null } | undefined
		const base = subir((url, req) => {
			if (url.pathname !== '/storage/v1/bucket/documentos') return new Response('', { status: 404 })
			recebido = { auth: req.headers.get('authorization'), apikey: req.headers.get('apikey') }
			return Response.json({ id: 'documentos' })
		})
		expect(await sondarSupabase(base, 'documentos', 'chave')).toBe(true)
		expect(recebido).toEqual({ auth: 'Bearer chave', apikey: 'chave' })
	})

	it('porta fechada não conta', async () => {
		const servidor = Bun.serve({ port: 0, fetch: () => new Response('') })
		const base = `http://127.0.0.1:${servidor.port}`
		servidor.stop(true)
		expect(await sondarSupabase(base, 'documentos', 'chave')).toBe(false)
	})
})

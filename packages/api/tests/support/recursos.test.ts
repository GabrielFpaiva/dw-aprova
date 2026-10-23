import { describe, expect, it } from 'bun:test'
import { escolher } from './recursos'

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

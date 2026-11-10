import { describe, expect, it } from 'bun:test'
import {
	type EstadoDoCarrossel,
	estadoInicial,
	gestoDoPonteiro,
	INTERVALO_DO_CARROSSEL_MS,
	proximoEstado,
	trocaSozinho,
} from './carrossel'

const TOTAL = 3
const em = (pagina: number, resto: Partial<EstadoDoCarrossel> = {}): EstadoDoCarrossel => ({
	pagina,
	gestos: 0,
	porGesto: false,
	segurando: { dedo: false, foco: false },
	...resto,
})
const segurando = (s: Partial<EstadoDoCarrossel['segurando']>) => ({ dedo: false, foco: false, ...s })

describe('carrossel da 01 · Abertura (tasks 113 e 119)', () => {
	it('troca a cada 3 s', () => {
		expect(INTERVALO_DO_CARROSSEL_MS).toBe(3000)
	})

	it('nasce na página pedida, sem nada segurando e sem gesto', () => {
		expect(estadoInicial(2)).toEqual(em(2))
		expect(estadoInicial()).toEqual(em(0))
	})

	it('o tempo passa para a página seguinte, e da última volta à primeira', () => {
		expect(proximoEstado(em(0), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(1)
		expect(proximoEstado(em(1), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(2)
		expect(proximoEstado(em(2), { tipo: 'TEMPO' }, TOTAL).pagina).toBe(0)
	})

	it('o tempo que vence com o dedo ou o foco segurando não troca a página', () => {
		expect(
			proximoEstado(em(0, { segurando: segurando({ dedo: true }) }), { tipo: 'TEMPO' }, TOTAL).pagina,
		).toBe(0)
		expect(
			proximoEstado(em(0, { segurando: segurando({ foco: true }) }), { tipo: 'TEMPO' }, TOTAL).pagina,
		).toBe(0)
	})

	it('o toque passa para a próxima, dando a volta na última', () => {
		expect(proximoEstado(em(0), { tipo: 'TOCAR' }, TOTAL).pagina).toBe(1)
		expect(proximoEstado(em(2), { tipo: 'TOCAR' }, TOTAL).pagina).toBe(0)
	})

	it('o arrasto para a esquerda passa, para a direita volta, e as duas pontas dão a volta', () => {
		expect(proximoEstado(em(0), { tipo: 'ARRASTAR', para: 'proxima' }, TOTAL).pagina).toBe(1)
		expect(proximoEstado(em(2), { tipo: 'ARRASTAR', para: 'proxima' }, TOTAL).pagina).toBe(0)
		expect(proximoEstado(em(1), { tipo: 'ARRASTAR', para: 'anterior' }, TOTAL).pagina).toBe(0)
		expect(proximoEstado(em(0), { tipo: 'ARRASTAR', para: 'anterior' }, TOTAL).pagina).toBe(2)
	})

	it('o gesto troca mesmo com o foco segurando, e conta um gesto', () => {
		const comFoco = em(0, { segurando: segurando({ foco: true }) })
		expect(proximoEstado(comFoco, { tipo: 'TOCAR' }, TOTAL)).toEqual({
			...comFoco,
			pagina: 1,
			gestos: 1,
			porGesto: true,
		})
	})

	it('cada gesto muda o estado, mesmo com uma página só: o contador sobe (o relógio recomeçar é provado no hook, na Abertura)', () => {
		const um = proximoEstado(em(0), { tipo: 'TOCAR' }, 1)
		expect(um.pagina).toBe(0)
		expect(um.gestos).toBe(1)
		expect(proximoEstado(um, { tipo: 'ARRASTAR', para: 'anterior' }, 1).gestos).toBe(2)
		expect(proximoEstado(um, { tipo: 'IR', pagina: 0 }, 1).gestos).toBe(2)
	})

	it('o toque no pontinho vai à página dele e conta como gesto; uma página que não existe não muda nada', () => {
		expect(proximoEstado(em(0), { tipo: 'IR', pagina: 2 }, TOTAL)).toEqual(
			em(2, { gestos: 1, porGesto: true }),
		)
		expect(proximoEstado(em(1), { tipo: 'IR', pagina: 3 }, TOTAL)).toEqual(em(1))
		expect(proximoEstado(em(1), { tipo: 'IR', pagina: -1 }, TOTAL)).toEqual(em(1))
	})

	it('a troca sozinha desfaz o "por gesto"', () => {
		const depoisDoGesto = proximoEstado(em(0), { tipo: 'TOCAR' }, TOTAL)
		expect(depoisDoGesto.porGesto).toBe(true)
		expect(proximoEstado(depoisDoGesto, { tipo: 'TEMPO' }, TOTAL).porGesto).toBe(false)
	})

	it('o dedo e o foco seguram cada um por si: soltar um com o outro ainda dentro não solta o carrossel', () => {
		const comOsDois = proximoEstado(
			em(0, { segurando: segurando({ dedo: true }) }),
			{ tipo: 'SEGURAR', por: 'foco' },
			TOTAL,
		)
		expect(comOsDois.segurando).toEqual({ dedo: true, foco: true })
		const soOFoco = proximoEstado(comOsDois, { tipo: 'SOLTAR', por: 'dedo' }, TOTAL)
		expect(soOFoco.segurando).toEqual({ dedo: false, foco: true })
		expect(trocaSozinho(soOFoco, { total: TOTAL, movimentoReduzido: false })).toBe(false)
		const solto = proximoEstado(soOFoco, { tipo: 'SOLTAR', por: 'foco' }, TOTAL)
		expect(trocaSozinho(solto, { total: TOTAL, movimentoReduzido: false })).toBe(true)
	})

	it('troca sozinho só sem movimento reduzido, com mais de uma página e sem nada segurando', () => {
		expect(trocaSozinho(em(0), { total: TOTAL, movimentoReduzido: false })).toBe(true)
		expect(trocaSozinho(em(0), { total: TOTAL, movimentoReduzido: true })).toBe(false)
		expect(trocaSozinho(em(0), { total: 1, movimentoReduzido: false })).toBe(false)
		expect(
			trocaSozinho(em(0, { segurando: segurando({ dedo: true }) }), {
				total: TOTAL,
				movimentoReduzido: false,
			}),
		).toBe(false)
		expect(
			trocaSozinho(em(0, { segurando: segurando({ foco: true }) }), {
				total: TOTAL,
				movimentoReduzido: false,
			}),
		).toBe(false)
	})
})

describe('gestoDoPonteiro: o dedo desceu em `inicio` e subiu em `fim`', () => {
	const de = (dx: number, dy: number, duracaoMs = 100) =>
		gestoDoPonteiro({ x: 100, y: 100 }, { x: 100 + dx, y: 100 + dy }, duracaoMs)

	it('o toque dura menos de 500 ms: 499 ms passa, 500 ms não é nada', () => {
		expect(de(0, 0, 0)).toBe('toque')
		expect(de(0, 0, 499)).toBe('toque')
		expect(de(0, 0, 500)).toBeNull()
		expect(de(0, 0, 13_000)).toBeNull()
	})

	it('o arrasto não depende da duração', () => {
		expect(de(-60, 0, 2_000)).toBe('proxima')
		expect(de(60, 0, 2_000)).toBe('anterior')
	})

	it('menos de 10 px de distância é toque, em qualquer direção', () => {
		expect(de(0, 0)).toBe('toque')
		expect(de(9, 0)).toBe('toque')
		expect(de(0, -9)).toBe('toque')
		expect(de(6, 6)).toBe('toque')
	})

	it('10 px ou mais, sem passar de 40 na horizontal, não é nada', () => {
		expect(de(10, 0)).toBeNull()
		expect(de(8, 8)).toBeNull()
		expect(de(40, 0)).toBeNull()
		expect(de(-40, 0)).toBeNull()
	})

	it('mais de 40 px na horizontal e mais que na vertical é arrasto; para a esquerda passa', () => {
		expect(de(-41, 0)).toBe('proxima')
		expect(de(41, 0)).toBe('anterior')
		expect(de(-60, 20)).toBe('proxima')
		expect(de(60, -20)).toBe('anterior')
	})

	it('o gesto que anda mais na vertical, ou na diagonal exata, é rolagem: não é nada', () => {
		expect(de(41, 41)).toBeNull()
		expect(de(-41, -41)).toBeNull()
		expect(de(41, 60)).toBeNull()
		expect(de(0, 41)).toBeNull()
		expect(de(0, -100)).toBeNull()
	})
})

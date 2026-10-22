import { describe, expect, test } from 'bun:test'
import { type AlvoDaRoda, instalarRodaNaMargem, pixelsDaRoda } from './rodaNaMargem'

describe('pixelsDaRoda', () => {
	test('pixel passa como veio, linha vale 16 e página vale a altura do contêiner', () => {
		expect(pixelsDaRoda({ deltaY: 120, deltaMode: 0 }, 500)).toBe(120)
		expect(pixelsDaRoda({ deltaY: 3, deltaMode: 1 }, 500)).toBe(48)
		expect(pixelsDaRoda({ deltaY: 1, deltaMode: 2 }, 500)).toBe(500)
		expect(pixelsDaRoda({ deltaY: -1, deltaMode: 2 }, 500)).toBe(-500)
	})
})

/** Um `window` de mentira: guarda o ouvinte e a media query, e deixa o teste disparar os dois. */
function montar(casa: boolean) {
	let ouvinte: ((e: WheelEvent) => void) | undefined
	let opcoes: unknown
	let aoMudar: (() => void) | undefined
	const media = {
		matches: casa,
		addEventListener: (_: string, f: () => void) => {
			aoMudar = f
		},
		removeEventListener: () => {
			aoMudar = undefined
		},
	}
	const janela = {
		matchMedia: () => media,
		addEventListener: (_: string, f: (e: WheelEvent) => void, o: unknown) => {
			ouvinte = f
			opcoes = o
		},
		removeEventListener: () => {
			ouvinte = undefined
		},
	}
	const rolou: Array<{ top: number }> = []
	const conteiner = { clientHeight: 400, scrollBy: (o: { top: number }) => rolou.push(o) }
	const raiz = { contains: (n: unknown) => n === 'dentro' }
	const documento = {
		getElementById: () => raiz,
		querySelector: (s: string) => (s === '[data-rola]' ? conteiner : null),
	}
	return {
		janela,
		documento,
		rolou,
		media,
		conteiner,
		roda: (alvo: unknown, deltaY: number, deltaMode = 0) =>
			ouvinte?.({ target: alvo, deltaY, deltaMode } as unknown as WheelEvent),
		ligado: () => ouvinte !== undefined,
		opcoes: () => opcoes,
		trocarMedia: (casa: boolean) => {
			media.matches = casa
			aoMudar?.()
		},
	}
}

const instalar = (m: ReturnType<typeof montar>) =>
	instalarRodaNaMargem(
		m.janela as unknown as AlvoDaRoda['janela'],
		m.documento as unknown as AlvoDaRoda['documento'],
	)

describe('instalarRodaNaMargem', () => {
	test('com ponteiro fino, a roda fora da coluna rola o contêiner da tela, em ouvinte passivo', () => {
		const m = montar(true)
		instalar(m)
		expect(m.opcoes()).toEqual({ passive: true })
		m.roda('margem', 120)
		expect(m.rolou).toEqual([{ top: 120 }])
	})

	test('a roda dentro do #raiz fica com o navegador', () => {
		const m = montar(true)
		instalar(m)
		m.roda('dentro', 120)
		expect(m.rolou).toEqual([])
	})

	test('sem a media query, o ouvinte nem existe; e liga e desliga com ela', () => {
		const m = montar(false)
		instalar(m)
		expect(m.ligado()).toBe(false)
		m.trocarMedia(true)
		expect(m.ligado()).toBe(true)
		m.roda('margem', 10)
		expect(m.rolou).toEqual([{ top: 10 }])
		m.trocarMedia(false)
		expect(m.ligado()).toBe(false)
	})

	test('linha e página viram pixels; sem contêiner que rola, nada acontece', () => {
		const m = montar(true)
		instalar(m)
		m.roda('margem', 2, 1)
		m.roda('margem', 1, 2)
		expect(m.rolou).toEqual([{ top: 32 }, { top: 400 }])
		m.documento.querySelector = () => null
		m.roda('margem', 5)
		expect(m.rolou).toHaveLength(2)
	})

	test('deltaY zero não rola', () => {
		const m = montar(true)
		instalar(m)
		m.roda('margem', 0)
		expect(m.rolou).toEqual([])
	})

	test('a função devolvida desinstala', () => {
		const m = montar(true)
		const desinstalar = instalar(m)
		desinstalar()
		expect(m.ligado()).toBe(false)
	})
})

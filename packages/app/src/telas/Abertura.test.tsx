import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { Abertura, PAGINAS_DA_ABERTURA } from './Abertura'

const html = (props: Partial<Parameters<typeof Abertura>[0]> = {}) =>
	renderToStaticMarkup(<Abertura aoComecar={() => {}} {...props} />)

/** O grupo de cada página, na ordem: `aria-hidden` diz se ela está à vista. */
const paginas = (markup: string) =>
	[...markup.matchAll(/<div[^>]*aria-roledescription="página"[^>]*>/g)].map(m => m[0])
const pontinhos = (markup: string) =>
	[...markup.matchAll(/<button[^>]*aria-label="Página \d de \d"[^>]*>/g)].map(m => m[0])

describe('01 · Abertura com o carrossel (task 113)', () => {
	it('as três páginas estão na tela, e só a atual fica exposta', () => {
		const markup = html({ paginaInicial: 1 })
		expect(PAGINAS_DA_ABERTURA).toHaveLength(3)
		for (const pagina of PAGINAS_DA_ABERTURA) expect(markup).toContain(pagina.frase)
		const grupos = paginas(markup)
		expect(grupos).toHaveLength(3)
		expect(grupos.map(g => g.includes('aria-hidden="true"'))).toEqual([true, false, true])
		expect(grupos[1]).toContain('aria-label="2 de 3"')
	})

	it('cada pontinho é um botão com o número da página, e o da atual é marcado', () => {
		const botoes = pontinhos(html({ paginaInicial: 2 }))
		expect(botoes).toHaveLength(3)
		expect(botoes.map(b => b.includes('aria-current="true"'))).toEqual([false, false, true])
		expect(botoes[0]).toContain('aria-label="Página 1 de 3"')
	})

	it('girando, o leitor de tela não anuncia cada troca; parado, anuncia', () => {
		expect(html()).toContain('aria-live="off"')
		expect(html({ girar: false })).toContain('aria-live="polite"')
	})

	it('a sessão que terminou continua com o aviso em cima do carrossel', () => {
		expect(html({ aviso: 'Sua sessão terminou.' })).toContain('Sua sessão terminou.')
	})

	it('com o endereço do Hub, mostra o link discreto para o corretor ou o correspondente', () => {
		expect(html()).not.toContain('DW Hub')
		const markup = html({ urlDoHub: 'https://x.test/dwhub/login' })
		expect(markup).toContain('href="https://x.test/dwhub/login"')
		expect(markup).toContain('Você é corretor ou correspondente e gostaria de acessar o DW Hub?')
	})
})

/**
 * O carrossel montado no DOM do happy-dom, com o relógio falso e os pointer events que o aparelho manda (task 119).
 * O arrasto de verdade, com o dedo, é do e2e; aqui o evento é o do DOM e o relógio é o do `jest`.
 */
describe('01 · Abertura com toque, arrasto e relógio de 3 s (task 119)', () => {
	let raiz: Root
	let alvo: HTMLElement
	let reduzido = false
	const matchMediaOriginal = (globalThis as { window?: Window }).window?.matchMedia

	beforeAll(() => {
		GlobalRegistrator.register()
		;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
	})
	afterAll(async () => {
		await new Promise(r => setTimeout(r, 50))
		GlobalRegistrator.unregister()
	})
	afterEach(async () => {
		await act(async () => raiz.unmount())
		alvo.remove()
		jest.useRealTimers()
		reduzido = false
		if (matchMediaOriginal) window.matchMedia = matchMediaOriginal
	})

	async function montar(props: Partial<Parameters<typeof Abertura>[0]> = {}) {
		window.matchMedia = ((consulta: string) => ({
			matches: reduzido,
			media: consulta,
			addEventListener: () => {},
			removeEventListener: () => {},
		})) as unknown as typeof window.matchMedia
		jest.useFakeTimers()
		alvo = document.createElement('div')
		document.body.append(alvo)
		raiz = createRoot(alvo)
		await act(async () => raiz.render(<Abertura aoComecar={() => {}} {...props} />))
	}

	const secao = () => alvo.querySelector('section') as HTMLElement
	const pontinho = (i: number) => alvo.querySelectorAll('button[aria-label^="Página"]')[i] as HTMLElement
	/** A página à vista: a única que não está escondida. */
	const pagina = () =>
		[...alvo.querySelectorAll('[aria-roledescription="página"]')].findIndex(
			g => g.getAttribute('aria-hidden') !== 'true',
		)
	const ponteiro = (
		onde: Element,
		tipo: string,
		x = 100,
		y = 100,
		{ id = 1, pointerType = 'touch', button = 0 } = {},
	) =>
		act(async () => {
			onde.dispatchEvent(
				new PointerEvent(tipo, {
					bubbles: true,
					clientX: x,
					clientY: y,
					pointerId: id,
					pointerType,
					button,
				}),
			)
		})
	const passar = (ms: number) => act(async () => jest.advanceTimersByTime(ms))

	it('sem ninguém, troca a cada 3 s', async () => {
		await montar()
		expect(pagina()).toBe(0)
		await passar(2999)
		expect(pagina()).toBe(0)
		await passar(1)
		expect(pagina()).toBe(1)
		await passar(3000)
		expect(pagina()).toBe(2)
	})

	it('um toque na imagem passa para a próxima', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown')
		await ponteiro(secao(), 'pointerup', 103, 100)
		expect(pagina()).toBe(1)
	})

	it('arrastar para a esquerda passa, para a direita volta, dando a volta nas pontas', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown', 200)
		await ponteiro(secao(), 'pointerup', 100)
		expect(pagina()).toBe(1)
		await ponteiro(secao(), 'pointerdown', 100)
		await ponteiro(secao(), 'pointerup', 200)
		expect(pagina()).toBe(0)
		await ponteiro(secao(), 'pointerdown', 100)
		await ponteiro(secao(), 'pointerup', 200)
		expect(pagina()).toBe(2)
	})

	it('rolar na vertical, ou mexer pouco além do toque, não troca', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown', 100, 100)
		await ponteiro(secao(), 'pointerup', 110, 300)
		await ponteiro(secao(), 'pointerdown', 100, 100)
		await ponteiro(secao(), 'pointerup', 108, 108)
		expect(pagina()).toBe(0)
	})

	it('o toque no pontinho vai à página dele e não conta como toque na imagem', async () => {
		await montar()
		await ponteiro(pontinho(2), 'pointerdown')
		await ponteiro(pontinho(2), 'pointerup')
		expect(pagina()).toBe(0)
		await act(async () => pontinho(2).click())
		expect(pagina()).toBe(2)
	})

	it('o dedo na tela segura o relógio até soltar, e depois ele recomeça do zero', async () => {
		await montar()
		await passar(2000)
		await ponteiro(secao(), 'pointerdown', 100, 100)
		await passar(10_000)
		expect(pagina()).toBe(0)
		// soltou sem gesto (parado a 20 px): o relógio conta 3 s dali
		await ponteiro(secao(), 'pointerup', 120, 100)
		await passar(2999)
		expect(pagina()).toBe(0)
		await passar(1)
		expect(pagina()).toBe(1)
	})

	it('pointercancel e pointerleave só soltam, sem trocar', async () => {
		await montar()
		// o React entrega o `onPointerLeave` pelo `pointerout` que sai da seção para fora dela
		for (const tipo of ['pointercancel', 'pointerout']) {
			await ponteiro(secao(), 'pointerdown')
			await ponteiro(secao(), tipo, 300)
			expect(pagina()).toBe(0)
		}
		await passar(3000)
		expect(pagina()).toBe(1)
	})

	/** O toque como o iPhone manda (`touches`: os dedos que ficam na tela; `changedTouches`: os que mudaram). */
	const toque = (tipo: string, dedos: { id: number; x: number; y: number }[], naTela: number[] = []) =>
		act(async () => {
			const lista = (ds: { id: number; x: number; y: number }[]) =>
				ds.map(d => ({ identifier: d.id, clientX: d.x, clientY: d.y, target: secao() }))
			const evento = new Event(tipo, { bubbles: true }) as Event & Record<string, unknown>
			Object.assign(evento, {
				changedTouches: lista(dedos),
				touches: lista(naTela.map(id => ({ id, x: 0, y: 0 }))),
			})
			secao().dispatchEvent(evento)
		})

	it('no iPhone, o arrasto que o navegador cancela (pointercancel) termina pelo touchend e troca a página', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown', 200, 100)
		await toque('touchstart', [{ id: 7, x: 200, y: 100 }], [7])
		// o WebKit toma o gesto que saiu na diagonal: cancela o ponteiro, mas o toque segue até o fim
		await ponteiro(secao(), 'pointercancel', 190, 104)
		await ponteiro(secao(), 'pointerout', 190, 104)
		await toque('touchend', [{ id: 7, x: 100, y: 130 }])
		expect(pagina()).toBe(1)
	})

	it('o touchend depois de um pointerup que já mediu o gesto não troca duas vezes', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown', 200, 100)
		await toque('touchstart', [{ id: 7, x: 200, y: 100 }], [7])
		await ponteiro(secao(), 'pointerup', 100, 100)
		await toque('touchend', [{ id: 7, x: 100, y: 100 }])
		expect(pagina()).toBe(1)
	})

	it('a pinça cancelada não vira arrasto quando os dedos sobem', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown', 200, 100, { id: 1 })
		await toque('touchstart', [{ id: 7, x: 200, y: 100 }], [7])
		await toque('touchstart', [{ id: 8, x: 260, y: 100 }], [7, 8])
		await ponteiro(secao(), 'pointercancel', 200, 100, { id: 1 })
		await toque('touchend', [{ id: 8, x: 320, y: 100 }], [7])
		await toque('touchend', [{ id: 7, x: 100, y: 100 }])
		expect(pagina()).toBe(0)
	})

	it('o gesto aos 2,9 s não deixa trocar aos 3,0 s: a troca sozinha vem 3 s depois do gesto', async () => {
		await montar()
		await passar(2900)
		await ponteiro(secao(), 'pointerdown')
		await ponteiro(secao(), 'pointerup')
		expect(pagina()).toBe(1)
		await passar(100)
		expect(pagina()).toBe(1)
		await passar(2899)
		expect(pagina()).toBe(1)
		await passar(1)
		expect(pagina()).toBe(2)
	})

	it('o pontinho também recomeça o relógio', async () => {
		await montar()
		await passar(2900)
		await act(async () => pontinho(2).click())
		await passar(2999)
		expect(pagina()).toBe(2)
		await passar(1)
		expect(pagina()).toBe(0)
	})

	it('o aria-live fica polite depois de um gesto, até a próxima troca sozinha', async () => {
		await montar()
		const vivo = () => alvo.querySelector('[aria-live]')?.getAttribute('aria-live')
		expect(vivo()).toBe('off')
		await ponteiro(secao(), 'pointerdown')
		await ponteiro(secao(), 'pointerup')
		expect(vivo()).toBe('polite')
		await passar(3000)
		expect(vivo()).toBe('off')
	})

	it('a seção deixa a rolagem na vertical com o navegador', async () => {
		await montar()
		expect(secao().className).toContain('touch-pan-y')
	})

	it('a pinça fica com o navegador, que manda o pointercancel: a seção deixa pan-y e pinch-zoom', async () => {
		await montar()
		expect(secao().className.split(' ')).toContain('touch-pinch-zoom')
	})

	it('o dedo que fica 500 ms ou mais parado só solta o relógio: não passa a página', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown')
		await passar(499)
		await ponteiro(secao(), 'pointerup')
		expect(pagina()).toBe(1)
		await ponteiro(secao(), 'pointerdown')
		await passar(13_000)
		await ponteiro(secao(), 'pointerup')
		expect(pagina()).toBe(1)
		// soltou: o relógio conta 3 s dali
		await passar(2999)
		expect(pagina()).toBe(1)
		await passar(1)
		expect(pagina()).toBe(2)
	})

	it('com dois dedos, o que não pousou primeiro não solta o relógio nem mede o gesto', async () => {
		await montar()
		await ponteiro(secao(), 'pointerdown', 200, 100, { id: 1 })
		await ponteiro(secao(), 'pointerdown', 100, 100, { id: 2 })
		// o segundo dedo sobe longe do pouso do primeiro: nada de arrasto fantasma
		await ponteiro(secao(), 'pointerup', 100, 100, { id: 2 })
		await ponteiro(secao(), 'pointercancel', 100, 100, { id: 2 })
		await ponteiro(secao(), 'pointerout', 100, 100, { id: 2 })
		expect(pagina()).toBe(0)
		// o primeiro ainda está na tela: o relógio continua preso
		await passar(10_000)
		expect(pagina()).toBe(0)
		await ponteiro(secao(), 'pointerup', 100, 100, { id: 1 })
		expect(pagina()).toBe(1)
	})

	it('só o botão esquerdo do mouse entra no gesto: o clique direito na imagem não passa a página', async () => {
		await montar()
		const mouse = { pointerType: 'mouse' }
		await ponteiro(secao(), 'pointerdown', 100, 100, { ...mouse, button: 2 })
		await ponteiro(secao(), 'pointerup', 100, 100, { ...mouse, button: 2 })
		expect(pagina()).toBe(0)
		await ponteiro(secao(), 'pointerdown', 100, 100, { ...mouse, button: 0 })
		await ponteiro(secao(), 'pointerup', 100, 100, { ...mouse, button: 0 })
		expect(pagina()).toBe(1)
	})

	it('o toque no pontinho da página que já está à vista, aos 2,9 s, recomeça o relógio: a troca vem aos 5,9 s', async () => {
		await montar()
		await passar(2900)
		await act(async () => pontinho(0).click())
		expect(pagina()).toBe(0)
		await passar(100)
		expect(pagina()).toBe(0)
		await passar(2899)
		expect(pagina()).toBe(0)
		await passar(1)
		expect(pagina()).toBe(1)
	})

	it('com movimento reduzido nada troca sozinho, mas o gesto troca', async () => {
		reduzido = true
		await montar()
		await passar(20_000)
		expect(pagina()).toBe(0)
		await ponteiro(secao(), 'pointerdown', 200)
		await ponteiro(secao(), 'pointerup', 100)
		expect(pagina()).toBe(1)
		await passar(20_000)
		expect(pagina()).toBe(1)
	})
})

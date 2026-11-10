import { afterEach, describe, expect, it } from 'bun:test'
import { isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
	capturarInstalacao,
	deveMostrarInstalar,
	ehIphone,
	eventoGuardado,
	instalar,
	limparInstalacao,
	PainelDeInstalar,
	pedidoDeInstalar,
} from './InstalarNoCelular'

afterEach(limparInstalacao)

const aberto = { pedido: true, standalone: false, dispensado: false }

describe('deveMostrarInstalar', () => {
	it('sem ?instalar=1 não mostra', () => {
		expect(deveMostrarInstalar({ ...aberto, pedido: false })).toBe(false)
	})
	it('em standalone não mostra', () => {
		expect(deveMostrarInstalar({ ...aberto, standalone: true })).toBe(false)
	})
	it('dispensado não mostra', () => {
		expect(deveMostrarInstalar({ ...aberto, dispensado: true })).toBe(false)
	})
	it('com ?instalar=1, fora de standalone e não dispensado, mostra', () => {
		expect(deveMostrarInstalar(aberto)).toBe(true)
	})
})

/** Desce a árvore de elementos até o botão, sem montar no DOM (só um arquivo pode, ver montadas.test.tsx). */
function acharBotao(no: unknown, texto: string): { props: { onClick: () => void } } {
	const achar = (n: unknown): unknown => {
		if (Array.isArray(n)) return n.map(achar).find(Boolean)
		if (!isValidElement<{ children?: unknown }>(n)) return undefined
		return n.props.children === texto ? n : achar(n.props.children)
	}
	return achar(no) as never
}

describe('PainelDeInstalar', () => {
	it('com o evento, o botão Instalar chama prompt() uma vez', () => {
		let chamadas = 0
		const evento = { prompt: async () => void chamadas++ }
		const el = PainelDeInstalar({
			iphone: false,
			evento,
			aoInstalar: () => evento.prompt(),
			aoDispensar: () => {},
		})
		const botao = acharBotao(el, 'Instalar')
		botao.props.onClick()
		expect(chamadas).toBe(1)
	})
	it('no iPhone mostra os passos', () => {
		const html = renderToStaticMarkup(<PainelDeInstalar iphone evento={null} aoDispensar={() => {}} />)
		expect(html).toContain('<ol')
		expect(html).toContain('Compartilhar')
		expect(html).toContain('Adicionar à tela de início')
		expect(html).not.toContain('>Instalar<')
		expect(html).not.toMatch(/<p[^>]*>(?:(?!<\/p>).)*<ol/s)
	})
	it('ehIphone reconhece o UA', () => {
		expect(ehIphone('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true)
		expect(ehIphone('Mozilla/5.0 (Linux; Android 14) Chrome/120')).toBe(false)
		const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'
		expect(ehIphone(mac, 5)).toBe(true)
		expect(ehIphone(mac, 0)).toBe(false)
		expect(ehIphone(mac)).toBe(false)
	})
})

describe('captura do beforeinstallprompt', () => {
	it('o ?instalar=1 da abertura sobrevive ao redirect que apaga a busca', () => {
		const alvo = Object.assign(new EventTarget(), { location: { search: '?instalar=1' } })
		const desfazer = capturarInstalacao(alvo as unknown as Window)
		alvo.location.search = '' // a rota `/` redireciona e a busca some
		expect(pedidoDeInstalar()).toBe(true)
		desfazer()
		const outro = Object.assign(new EventTarget(), { location: { search: '?c=1' } })
		capturarInstalacao(outro as unknown as Window)()
		expect(pedidoDeInstalar()).toBe(false)
	})
	it('o evento disparado antes de montar continua oferecido', () => {
		const alvo = new EventTarget()
		const desfazer = capturarInstalacao(alvo as unknown as Window)
		let chamadas = 0
		let evitado = false
		const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
			prompt: async () => void chamadas++,
		})
		e.preventDefault = () => {
			evitado = true
		}
		alvo.dispatchEvent(e)
		expect(evitado).toBe(true)
		expect(eventoGuardado()).toBe(e as never)
		desfazer()
		limparInstalacao()
	})
	it('depois do prompt() o evento é descartado', async () => {
		const evento = { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'accepted' }) }
		const alvo = new EventTarget()
		const desfazer = capturarInstalacao(alvo as unknown as Window)
		alvo.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), evento))
		await instalar(eventoGuardado() as never)
		expect(eventoGuardado()).toBeNull()
		desfazer()
	})
	it('appinstalled descarta o evento', () => {
		const alvo = new EventTarget()
		const desfazer = capturarInstalacao(alvo as unknown as Window)
		alvo.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => {} }))
		alvo.dispatchEvent(new Event('appinstalled'))
		expect(eventoGuardado()).toBeNull()
		desfazer()
	})
})

describe('instalar com prompt rejeitado', () => {
	it('não propaga a rejeição e descarta o evento', async () => {
		const alvo = new EventTarget()
		const desfazer = capturarInstalacao(alvo as unknown as Window)
		alvo.dispatchEvent(
			Object.assign(new Event('beforeinstallprompt'), { prompt: async () => Promise.reject(new Error('x')) }),
		)
		expect(eventoGuardado()).not.toBeNull()
		await instalar(eventoGuardado() as never)
		expect(eventoGuardado()).toBeNull()
		desfazer()
	})
})

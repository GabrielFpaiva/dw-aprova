import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { deveMostrarInstalar, ehIphone, PainelDeInstalar } from './InstalarNoCelular'

const aberto = { busca: '?instalar=1', standalone: false, dispensado: false }

describe('deveMostrarInstalar', () => {
	it('sem ?instalar=1 não mostra', () => {
		expect(deveMostrarInstalar({ ...aberto, busca: '' })).toBe(false)
		expect(deveMostrarInstalar({ ...aberto, busca: '?instalar=0' })).toBe(false)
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

describe('PainelDeInstalar', () => {
	it('com o evento, o botão Instalar chama prompt() uma vez', () => {
		let chamadas = 0
		const evento = { prompt: async () => void chamadas++ }
		const el = PainelDeInstalar({ iphone: false, evento, aoDispensar: () => {} })
		// biome-ignore lint/suspicious/noExplicitAny: lê o onClick do botão sem montar no DOM
		const botao = ((el as any).props.children as any[])
			.flat(9)
			.find((f: any) => f?.props?.children === 'Instalar')
		botao.props.onClick()
		expect(chamadas).toBe(1)
	})
	it('no iPhone mostra os passos', () => {
		const html = renderToStaticMarkup(<PainelDeInstalar iphone evento={null} aoDispensar={() => {}} />)
		expect(html).toContain('Compartilhar')
		expect(html).toContain('Adicionar à tela de início')
		expect(html).not.toContain('>Instalar<')
	})
	it('ehIphone reconhece o UA', () => {
		expect(ehIphone('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true)
		expect(ehIphone('Mozilla/5.0 (Linux; Android 14) Chrome/120')).toBe(false)
	})
})

import { describe, expect, it } from 'bun:test'
import { ehIphone, linkDoAparelho, linkDoBotao, linksDoAcesso } from './acessoAoApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'

describe('acessoAoApp', () => {
	it('linksDoAcesso: a Play, a App Store e a versão web com ?instalar=1', () => {
		expect(linksDoAcesso()).toEqual({
			android: 'https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app',
			ios: 'https://apps.apple.com/br/app/dw-aprova/id6836589472',
			web: 'https://dw-aprova-app.vercel.app/?instalar=1',
		})
	})
	it('ehIphone: iPhone e iPad sim, Android não', () => {
		expect(ehIphone(IPHONE)).toBe(true)
		expect(ehIphone('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe(true)
		expect(ehIphone(ANDROID)).toBe(false)
		expect(ehIphone(MAC, 5)).toBe(true)
		expect(ehIphone(MAC, 0)).toBe(false)
		expect(ehIphone(MAC)).toBe(false)
	})
	it('linkDoAparelho: Play no Android, App Store no iPhone e no iPad, web no computador', () => {
		const { android, ios, web } = linksDoAcesso()
		expect(linkDoAparelho(ANDROID, 5)).toBe(android)
		expect(linkDoAparelho(IPHONE, 5)).toBe(ios)
		expect(linkDoAparelho(MAC, 5)).toBe(ios)
		expect(linkDoAparelho(MAC, 0)).toBe(web)
		expect(linkDoAparelho(WINDOWS)).toBe(web)
	})
	it('linkDoBotao: a loja no celular e, no computador, a seção com as duas lojas e a web', () => {
		const { android, ios } = linksDoAcesso()
		expect(linkDoBotao(ANDROID, 5)).toBe(android)
		expect(linkDoBotao(IPHONE, 5)).toBe(ios)
		expect(linkDoBotao(MAC, 5)).toBe(ios)
		expect(linkDoBotao(MAC, 0)).toBe('#baixar')
		expect(linkDoBotao(WINDOWS)).toBe('#baixar')
	})
})

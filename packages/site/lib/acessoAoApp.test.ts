import { describe, expect, it } from 'bun:test'
import { ehIphone, gravarLiberado, lerLiberado, linksDoAcesso } from './acessoAoApp'

const quebrado = {
	getItem: () => {
		throw new Error('bloqueado')
	},
	setItem: () => {
		throw new Error('bloqueado')
	},
}

describe('acessoAoApp', () => {
	it('lerLiberado devolve false quando o armazém lança', () => {
		expect(lerLiberado(quebrado)).toBe(false)
	})
	it('lerLiberado devolve true depois de gravarLiberado', () => {
		const dados = new Map<string, string>()
		const armazem = {
			getItem: (k: string) => dados.get(k) ?? null,
			setItem: (k: string, v: string) => void dados.set(k, v),
		}
		expect(lerLiberado(armazem)).toBe(false)
		gravarLiberado(armazem)
		expect(lerLiberado(armazem)).toBe(true)
	})
	it('gravarLiberado não lança com armazém que lança', () => {
		expect(() => gravarLiberado(quebrado)).not.toThrow()
	})
	it('linksDoAcesso sem apk traz só o web com ?instalar=1', () => {
		const l = linksDoAcesso({})
		expect(l.apk).toBeUndefined()
		expect(l.web).toBe('https://dw-aprova-app.vercel.app/?instalar=1')
	})
	it('linksDoAcesso traz sempre a página do app na App Store', () => {
		expect(linksDoAcesso({}).ios).toBe('https://apps.apple.com/br/app/dw-aprova/id6836589472')
	})
	it('linksDoAcesso traz o apk quando preenchido', () => {
		expect(linksDoAcesso({ apk: 'https://x/a.apk' }).apk).toBe('https://x/a.apk')
	})
	it('ehIphone: iPhone e iPad sim, Android não', () => {
		expect(ehIphone('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true)
		expect(ehIphone('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe(true)
		expect(ehIphone('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe(false)
		const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'
		expect(ehIphone(mac, 5)).toBe(true)
		expect(ehIphone(mac, 0)).toBe(false)
		expect(ehIphone(mac)).toBe(false)
	})
	it('sem argumento e sem localStorage: lê false e grava sem lançar', () => {
		expect(typeof localStorage).toBe('undefined')
		expect(lerLiberado()).toBe(false)
		expect(() => gravarLiberado()).not.toThrow()
	})
})

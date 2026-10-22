import { describe, expect, it } from 'bun:test'
import { fotoLiberada, imagensLiberadas } from './imagensLiberadas'

const CAMINHO = '/storage/v1/object/public/empreendimentos/**'

describe('imagensLiberadas', () => {
	it('o host do projeto, só o bucket público dos empreendimentos', () => {
		expect(imagensLiberadas('https://abc.supabase.co')).toEqual([
			{ protocol: 'https', hostname: 'abc.supabase.co', port: '', pathname: CAMINHO },
		])
	})

	it('guarda a porta (Supabase local) e ignora barra e caminho a mais na variável', () => {
		expect(imagensLiberadas('http://127.0.0.1:54321/')).toEqual([
			{ protocol: 'http', hostname: '127.0.0.1', port: '54321', pathname: CAMINHO },
		])
		expect(imagensLiberadas('https://abc.supabase.co/rest/v1')[0]?.hostname).toBe('abc.supabase.co')
	})

	it('sem a variável, vazia ou inválida: lista vazia, sem lançar', () => {
		for (const v of [undefined, '', '  ', 'não é url', 'ftp://abc.supabase.co'])
			expect(imagensLiberadas(v)).toEqual([])
	})
})

describe('fotoLiberada', () => {
	const lista = imagensLiberadas('https://abc.supabase.co')
	const bucket = 'https://abc.supabase.co/storage/v1/object/public/empreendimentos/a.jpg'

	it('o bucket do host do build passa', () => {
		expect(fotoLiberada(bucket, lista)).toBe(true)
	})

	it('outro projeto, outro domínio, outro bucket, outro protocolo ou porta, e "../": não', () => {
		for (const url of [
			'https://xyz.supabase.co/storage/v1/object/public/empreendimentos/a.jpg',
			'https://exemplo.com/storage/v1/object/public/empreendimentos/a.jpg',
			'https://abc.supabase.co/storage/v1/object/public/outro/a.jpg',
			'https://abc.supabase.co/storage/v1/object/public/empreendimentos',
			'http://abc.supabase.co/storage/v1/object/public/empreendimentos/a.jpg',
			'https://abc.supabase.co:8443/storage/v1/object/public/empreendimentos/a.jpg',
			'https://abc.supabase.co/storage/v1/object/public/empreendimentos/../privado/a.jpg',
			'não é url',
		])
			expect(fotoLiberada(url, lista)).toBe(false)
	})

	it('lista vazia: nada passa', () => {
		expect(fotoLiberada(bucket, [])).toBe(false)
	})
})

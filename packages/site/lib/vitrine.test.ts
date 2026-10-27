import { describe, expect, it } from 'bun:test'
import { IMOVEIS } from './conteudo'
import { imagensLiberadas } from './imagensLiberadas'
import { buscarImoveis, fotoOtimizavel, imoveisDaVitrine } from './vitrine'

/**
 * Task 74: a landing lê o catálogo publicado da API (`GET /vitrine/empreendimentos`) e cai no
 * conteúdo fixo quando a API não tem nada para mostrar ou falha. A landing nunca pode quebrar.
 */
const empreendimento = (extra: Record<string, unknown> = {}) => ({
	id: '0b7c7b5e-1111-4111-8111-111111111111',
	nome: 'Residencial Mirante',
	bairro: 'Bessa',
	cidade: 'João Pessoa',
	uf: 'PB',
	fotos: ['https://projeto.supabase.co/storage/v1/object/public/empreendimentos/fotos/a.jpg'],
	quartos: { de: 2, ate: 3 },
	metragem: { de: 42.5, ate: 58 },
	...extra,
})

const respostaCom = (corpo: unknown, status = 200) =>
	(async () => new Response(JSON.stringify(corpo), { status })) as unknown as typeof fetch

describe('imoveisDaVitrine', () => {
	it('endereço parcial não deixa vírgula e endereço ausente fica vazio', () => {
		const cards = imoveisDaVitrine({
			empreendimentos: [
				empreendimento({ bairro: 'Novo Geisel', cidade: '' }),
				empreendimento({ bairro: '', cidade: 'João Pessoa' }),
				empreendimento({ bairro: ' ', cidade: '' }),
			],
		})
		expect(cards.map(c => c.bairro)).toEqual(['Novo Geisel', 'João Pessoa', ''])
	})
	it('vira card: capa é a primeira foto, bairro com a cidade, quartos e metragem das disponíveis', () => {
		expect(imoveisDaVitrine({ empreendimentos: [empreendimento()] })).toEqual([
			{
				id: '0b7c7b5e-1111-4111-8111-111111111111',
				nome: 'Residencial Mirante',
				bairro: 'Bessa, João Pessoa',
				detalhe: '2 a 3 quartos, 42,5 a 58 m²',
				situacao: null,
				parcela: null,
				selos: [],
				foto: 'https://projeto.supabase.co/storage/v1/object/public/empreendimentos/fotos/a.jpg',
			},
		])
	})

	it('faixa de um valor só, singular do quarto, e sem unidade disponível não há detalhe', () => {
		const [um, sem] = imoveisDaVitrine({
			empreendimentos: [
				empreendimento({ id: 'a', quartos: { de: 1, ate: 1 }, metragem: { de: 40, ate: 40 } }),
				empreendimento({ id: 'b', quartos: null, metragem: null }),
			],
		})
		expect(um?.detalhe).toBe('1 quarto, 40 m²')
		expect(sem?.detalhe).toBeNull()
	})

	it('empreendimento sem foto fica fora: a faixa é de fotos', () => {
		expect(imoveisDaVitrine({ empreendimentos: [empreendimento({ fotos: [] })] })).toEqual([])
	})

	it('foto que não é URL http(s) fica fora, e a URL entra normalizada', () => {
		const lidos = imoveisDaVitrine({
			empreendimentos: [
				empreendimento({ id: 'a', fotos: ['javascript:alert(1)'] }),
				empreendimento({ id: 'b', fotos: ['/relativa.jpg'] }),
				empreendimento({ id: 'c', fotos: ['https://x.supabase.co/a b".jpg'] }),
			],
		})
		expect(lidos.map(i => [i.id, i.foto])).toEqual([['c', 'https://x.supabase.co/a%20b%22.jpg']])
	})

	it('corpo fora do formato: nada, sem lançar', () => {
		for (const corpo of [null, 'x', {}, { empreendimentos: 'x' }, { empreendimentos: [{ id: 1 }] }])
			expect(imoveisDaVitrine(corpo)).toEqual([])
	})
})

describe('buscarImoveis', () => {
	it('com a vitrine cheia, mostra a vitrine', async () => {
		const imoveis = await buscarImoveis(respostaCom({ empreendimentos: [empreendimento()] }), 'http://api')
		expect(imoveis.map(i => i.nome)).toEqual(['Residencial Mirante'])
	})

	it('pede a vitrine na API configurada, sem token', async () => {
		const pedidos: [string, RequestInit | undefined][] = []
		const fetcher = (async (url: string, init?: RequestInit) => {
			pedidos.push([url, init])
			return new Response(JSON.stringify({ empreendimentos: [] }))
		}) as unknown as typeof fetch
		await buscarImoveis(fetcher, 'http://api/')
		expect(pedidos[0]?.[0]).toBe('http://api/vitrine/empreendimentos')
		expect(new Headers(pedidos[0]?.[1]?.headers).has('authorization')).toBe(false)
	})

	it('cai no conteúdo fixo: vitrine vazia, sem foto, erro HTTP, rede fora, JSON quebrado, sem API', async () => {
		const casos: [typeof fetch, string | undefined][] = [
			[respostaCom({ empreendimentos: [] }), 'http://api'],
			[respostaCom({ empreendimentos: [empreendimento({ fotos: [] })] }), 'http://api'],
			[respostaCom({ error: 'ERRO_INTERNO' }, 500), 'http://api'],
			[
				(async () => {
					throw new TypeError('fetch failed')
				}) as unknown as typeof fetch,
				'http://api',
			],
			[(async () => new Response('<html>')) as unknown as typeof fetch, 'http://api'],
			[respostaCom({ empreendimentos: [empreendimento()] }), undefined],
		]
		for (const [fetcher, api] of casos) expect(await buscarImoveis(fetcher, api)).toBe(IMOVEIS)
	})
})

describe('fotoOtimizavel', () => {
	const build = imagensLiberadas('https://abc.supabase.co')
	const bucket = 'https://abc.supabase.co/storage/v1/object/public/empreendimentos'

	it('foto local (o conteúdo fixo) é otimizável, com ou sem host liberado', () => {
		expect(fotoOtimizavel('/empreendimentos/imovel-fachada-topo.jpg', build)).toBe(true)
		expect(fotoOtimizavel('/empreendimentos/imovel-fachada-topo.jpg', [])).toBe(true)
	})

	it('foto do bucket do projeto do build é otimizável', () => {
		expect(fotoOtimizavel(`${bucket}/a.jpg`, build)).toBe(true)
	})

	it('outro projeto Supabase, outro domínio ou "//host" não são', () => {
		expect(
			fotoOtimizavel('https://xyz.supabase.co/storage/v1/object/public/empreendimentos/a.jpg', build),
		).toBe(false)
		expect(fotoOtimizavel('https://exemplo.com/a.jpg', build)).toBe(false)
		expect(fotoOtimizavel('//exemplo.com/a.jpg', build)).toBe(false)
	})

	it('aspas e espaço, já normalizados pelo `imoveisDaVitrine`, seguem otimizáveis no host liberado', () => {
		const [imovel] = imoveisDaVitrine({
			empreendimentos: [empreendimento({ fotos: [`${bucket}/a b".jpg`] })],
		})
		expect(imovel?.foto).toBe(`${bucket}/a%20b%22.jpg`)
		expect(fotoOtimizavel(imovel?.foto ?? '', build)).toBe(true)
	})

	it('sem a variável no build (lista vazia), a foto da vitrine sai crua', () => {
		expect(fotoOtimizavel(`${bucket}/a.jpg`, imagensLiberadas(undefined))).toBe(false)
	})
})

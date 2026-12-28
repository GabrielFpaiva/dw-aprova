import { describe, expect, it } from 'bun:test'
import { indexar, ligar, sinalDeAnuncio } from './sinalDeAnuncio'

const SITE = 'https://dwimoveisjp.com.br/seu-apartamento'
const daDuda = (anuncio: string | null) => sinalDeAnuncio({ anuncio, campanha: null, link: null })
const daPagina = (consulta: string, campanha: string | null = null, anuncio: string | null = null) =>
	sinalDeAnuncio({ anuncio, campanha, link: `${SITE}?${consulta}` })

describe('sinalDeAnuncio', () => {
	it('a Duda grava o id do anúncio, com ou sem o título', () => {
		const esperado = { porta: 'DUDA', anuncioId: '120212', campanhaId: null } as const
		expect(daDuda('120212 · Use seu FGTS')).toEqual(esperado)
		expect(daDuda('120212')).toEqual(esperado)
		// cortado em 120 caracteres, o id continua inteiro na frente
		expect(daDuda(`120212 · ${'x'.repeat(111)}`)).toEqual(esperado)
	})

	it('sem link e sem id não é anúncio', () => {
		for (const anuncio of [null, 'Post do FGTS', '12345', '12345 · Curto', '120212 lotes'])
			expect(daDuda(anuncio)).toBeNull()
	})

	it('a página do anúncio traz os ids na UTM', () => {
		expect(daPagina('utm_campaign=52575827191394', '52575827191394')).toEqual({
			porta: 'PAGINA',
			anuncioId: null,
			campanhaId: '52575827191394',
		})
		expect(daPagina('utm_content=120212', null, '120212')).toEqual({
			porta: 'PAGINA',
			anuncioId: '120212',
			campanhaId: null,
		})
	})

	it('utm_medium=paid_social diz que é anúncio, mesmo sem id que ligue', () => {
		expect(daPagina('utm_medium=paid_social&utm_campaign=fgts', 'fgts', 'video-1')).toEqual({
			porta: 'PAGINA',
			anuncioId: null,
			campanhaId: null,
		})
	})

	it('a bio, o link do corretor e o link malformado não são anúncio', () => {
		expect(daPagina('utm_source=instagram&utm_campaign=bio', 'bio')).toBeNull()
		expect(daPagina('corretor=ana01')).toBeNull()
		expect(sinalDeAnuncio({ anuncio: null, campanha: 'bio', link: 'nada disso' })).toBeNull()
	})
})

describe('ligar', () => {
	const indice = indexar({
		campanhas: [
			{ id: '900001', nome: 'FGTS', noAr: true, imagem: null },
			{ id: '900002', nome: 'Tour', noAr: true, imagem: null },
		],
		anuncios: [{ id: '120212', campanhaId: '900001' }],
	})
	const sinal = (anuncioId: string | null, campanhaId: string | null) =>
		ligar({ porta: 'PAGINA', anuncioId, campanhaId }, indice)

	it('o anúncio vence a campanha', () => expect(sinal('120212', '900002')).toBe('900001'))
	it('anúncio que a Meta não conhece cai na campanha', () => expect(sinal('777777', '900002')).toBe('900002'))
	it('sem nenhum dos dois não liga', () => {
		expect(sinal('777777', '888888')).toBeNull()
		expect(sinal(null, null)).toBeNull()
	})
})

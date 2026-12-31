import { describe, expect, it } from 'bun:test'
import { type FatosDoTrafego, montarTrafego, NAO_IDENTIFICADA } from './montarTrafego'

const DIAS = ['2026-12-01', '2026-12-02', '2026-12-03']
const FGTS = '900001'
const TOUR = '900002'
const VELHA = '900003'
const LIDA = new Date('2026-12-03T14:00:00-03:00')

let n = 0
const lead = (anuncio: string | null, dados: Partial<FatosDoTrafego['leads'][number]> = {}) => ({
	id: `l${n++}`,
	clienteId: `c${n}`,
	chegouEm: new Date('2026-12-02T10:00:00-03:00'),
	anuncio,
	campanha: null,
	link: null,
	visitou: false,
	assinou: false,
	...dados,
})
const daPagina = (campanha: string, dados: Partial<FatosDoTrafego['leads'][number]> = {}) =>
	lead(null, { campanha, link: `https://dw/x?utm_medium=paid_social&utm_campaign=${campanha}`, ...dados })

const fatos = (dados: Partial<FatosDoTrafego> = {}): FatosDoTrafego => ({
	catalogo: {
		campanhas: [
			{ id: FGTS, nome: 'FGTS', noAr: true, imagem: 'https://meta/f.jpg' },
			{ id: TOUR, nome: 'Tour', noAr: true, imagem: null },
			{ id: VELHA, nome: 'Velha', noAr: false, imagem: null },
		],
		anuncios: [
			{ id: '120001', campanhaId: FGTS },
			{ id: '120002', campanhaId: TOUR },
		],
	},
	lidaEm: LIDA,
	gastos: [],
	contatosDaDuda: [],
	leads: [],
	...dados,
})
const linha = (m: ReturnType<typeof montarTrafego>, id: string) => m.campanhas.find(c => c.id === id)

describe('montarTrafego', () => {
	const cheio = fatos({
		gastos: [
			{ campanhaId: FGTS, centavos: 10_000 },
			{ campanhaId: TOUR, centavos: 30_000 },
			{ campanhaId: TOUR, centavos: 1 },
		],
		contatosDaDuda: [{ anuncioId: '120001' }, { anuncioId: '120001' }, { anuncioId: '777777' }],
		leads: [
			lead('120001 · FGTS', { visitou: true, assinou: true }),
			lead('120001 · FGTS', { visitou: true }),
			lead('120001'),
			daPagina(TOUR),
			lead('777777 · Sumiu'),
			lead(null, { campanha: 'bio', link: 'https://dw/x?utm_campaign=bio' }),
		],
	})

	it('conta por campanha, da que mais gastou para a que menos', () => {
		const m = montarTrafego(cheio, DIAS)
		expect(m.campanhas.map(c => c.id)).toEqual([TOUR, FGTS, NAO_IDENTIFICADA])
		expect(linha(m, FGTS)).toEqual({
			id: FGTS,
			nome: 'FGTS',
			noAr: true,
			imagem: 'https://meta/f.jpg',
			investido: 10_000,
			contatos: 2,
			leads: 3,
			visitas: 2,
			contratos: 1,
			custoPorLead: 3333,
			custoPorVisita: 5000,
			custoPorContrato: 10_000,
		})
		// quem deixa o contato na página é contato e lead
		expect(linha(m, TOUR)).toMatchObject({ investido: 30_001, contatos: 1, leads: 1, custoPorContrato: null })
	})

	it('duas fichas da mesma pessoa são dois leads, com uma visita e um contrato só, na que chegou primeiro', () => {
		const daAna = { clienteId: 'ana', visitou: true, assinou: true }
		const m = montarTrafego(fatos({ leads: [lead('120001', daAna), daPagina(TOUR, daAna)] }), DIAS)
		expect(m.total).toMatchObject({ leads: 2, visitas: 1, contratos: 1 })
		expect(linha(m, FGTS)).toMatchObject({ visitas: 1, contratos: 1 })
		expect(linha(m, TOUR)).toMatchObject({ leads: 1, visitas: 0, contratos: 0 })
	})

	it('o lead de anúncio sem ligação tem linha própria, sem gasto nem custo', () => {
		expect(linha(montarTrafego(cheio, DIAS), NAO_IDENTIFICADA)).toMatchObject({
			nome: '',
			investido: null,
			contatos: 1,
			leads: 1,
			custoPorLead: null,
		})
	})

	it('o total é a soma das linhas, com a não identificada', () => {
		const { total, campanhas, noAr } = montarTrafego(cheio, DIAS)
		for (const chave of ['investido', 'contatos', 'leads', 'visitas', 'contratos'] as const)
			expect(total[chave]).toBe(campanhas.reduce((soma, c) => soma + (c[chave] ?? 0), 0))
		expect(total).toMatchObject({ investido: 40_001, leads: 5, custoPorLead: 8000 })
		expect(noAr).toBe(2)
	})

	describe('campanha de WhatsApp', () => {
		const WPP = '900004'
		const comWpp = fatos({
			...cheio,
			catalogo: {
				...cheio.catalogo,
				campanhas: [
					...cheio.catalogo.campanhas,
					{ id: WPP, nome: '[VENDAS] [WPP] [C] - 04/01/2027', noAr: true, imagem: null },
				],
			},
			gastos: [...cheio.gastos, { campanhaId: WPP, centavos: 900_000 }],
		})

		it('entra no investido e fica fora dos custos do total', () => {
			const m = montarTrafego(comWpp, DIAS)
			expect(m.total).toEqual({ ...montarTrafego(cheio, DIAS).total, investido: 940_001 })
			expect(m.foraDoCusto).toBe(900_000)
			expect(linha(m, WPP)).toMatchObject({ investido: 900_000, leads: 0, custoPorLead: null })
		})

		it('o lead que se ligar a ela sai do custo junto com o gasto', () => {
			const m = montarTrafego({ ...comWpp, leads: [...comWpp.leads, daPagina(WPP)] }, DIAS)
			expect(m.total).toMatchObject({ leads: 6, custoPorLead: 8000 })
		})

		it('escolhida no filtro, o custo é o dela', () => {
			const m = montarTrafego({ ...comWpp, leads: [daPagina(WPP)] }, DIAS, WPP)
			expect(m.total).toMatchObject({ investido: 900_000, custoPorLead: 900_000 })
			expect(m.foraDoCusto).toBe(0)
		})
	})

	it('conta os leads por dia de Fortaleza e por porta', () => {
		const m = montarTrafego(
			fatos({
				leads: [
					lead('120001', { chegouEm: new Date('2026-12-01T23:30:00-03:00') }),
					daPagina(TOUR, { chegouEm: new Date('2026-12-03T00:00:00-03:00') }),
				],
			}),
			DIAS,
		)
		expect(m.porDia).toEqual([
			{ dia: '2026-12-01', duda: 1, pagina: 0 },
			{ dia: '2026-12-02', duda: 0, pagina: 0 },
			{ dia: '2026-12-03', duda: 0, pagina: 1 },
		])
	})

	it('mês sem gasto e sem lead: zero investido e nenhum custo; a que saiu do ar não aparece', () => {
		const m = montarTrafego(fatos(), DIAS)
		expect(m.total).toMatchObject({ investido: 0, leads: 0, custoPorLead: null, custoPorContrato: null })
		expect(m.campanhas.map(c => c.id)).toEqual([FGTS, TOUR])
	})

	it('a que saiu do ar aparece se gastou no mês', () => {
		const m = montarTrafego(fatos({ gastos: [{ campanhaId: VELHA, centavos: 5 }] }), DIAS)
		expect(m.campanhas[0]).toMatchObject({ id: VELHA, noAr: false, investido: 5 })
	})

	it('sem leitura da Meta não há gasto, e os leads continuam contados', () => {
		const m = montarTrafego(
			fatos({ lidaEm: null, catalogo: { campanhas: [], anuncios: [] }, leads: [lead('120001')] }),
			DIAS,
		)
		expect(m.total).toMatchObject({ investido: null, leads: 1, custoPorLead: null })
		expect(m.campanhas.map(c => c.id)).toEqual([NAO_IDENTIFICADA])
	})

	it('o filtro recorta tudo, menos as opções', () => {
		const m = montarTrafego(cheio, DIAS, FGTS)
		expect(m.campanhas.map(c => c.id)).toEqual([FGTS])
		expect(m.total).toMatchObject({ investido: 10_000, leads: 3 })
		expect(m.noAr).toBe(1)
		expect(m.porDia.reduce((soma, d) => soma + d.duda + d.pagina, 0)).toBe(3)
		expect(m.opcoes.map(o => o.id)).toEqual([TOUR, FGTS, NAO_IDENTIFICADA])
		expect(montarTrafego(cheio, DIAS, NAO_IDENTIFICADA).total).toMatchObject({ investido: null, leads: 1 })
	})

	it('campanha do filtro que não existe: tudo zerado', () => {
		const m = montarTrafego(cheio, DIAS, 'nada')
		expect(m.campanhas).toEqual([])
		expect(m.total).toMatchObject({ investido: 0, leads: 0, custoPorLead: null })
	})
})

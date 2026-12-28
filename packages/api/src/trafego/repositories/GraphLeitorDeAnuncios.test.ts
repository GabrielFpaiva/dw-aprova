import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { GraphLeitorDeAnuncios } from './GraphLeitorDeAnuncios'

const CONTA = 'https://graph.facebook.com/v27.0/act_1635450838219289'
const TOKEN = 'token-de-teste'

type Pagina = { data: object[]; paging?: object }

describe('GraphLeitorDeAnuncios', () => {
	let fetchFalso: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>
	let log: ReturnType<typeof spyOn<typeof console, 'error'>>
	/** As páginas de cada lista, na ordem: a segunda só sai com o cursor da primeira. */
	let conta: { campaigns: Pagina[]; ads: Pagina[]; insights: Pagina[] }
	const pedidos = (lista: string) =>
		fetchFalso.mock.calls
			.map(([url]) => new URL(String(url)))
			.filter(url => `${url.origin}${url.pathname}` === `${CONTA}/${lista}`)
	const ler = async () => {
		const leitura = await new GraphLeitorDeAnuncios().ler('2026-12-01')
		return { ...leitura, campanhas: leitura.campanhas.sort((a, b) => a.id.localeCompare(b.id)) }
	}
	const falha = async () => {
		log.mockClear()
		const erro = await erroDe(ler())
		return { erro, logado: log.mock.calls.flat().join('\n') }
	}

	beforeEach(() => {
		log = spyOn(console, 'error').mockImplementation(() => {})
		process.env.META_ADS_TOKEN = TOKEN
		conta = {
			campaigns: [
				{
					data: [
						{ id: '1', name: '[IA] Porto Resort', effective_status: 'ACTIVE' },
						{ id: '2', name: 'FGTS', effective_status: 'PAUSED' },
						{ id: '3', name: 'Antiga', effective_status: 'ARCHIVED' },
					],
				},
			],
			ads: [
				{
					data: [
						{
							id: '11',
							campaign_id: '1',
							effective_status: 'PAUSED',
							creative: { thumbnail_url: 'https://m/11' },
						},
						{
							id: '12',
							campaign_id: '1',
							effective_status: 'ACTIVE',
							creative: { thumbnail_url: 'https://m/12' },
						},
						{ id: '21', campaign_id: '2', effective_status: 'CAMPAIGN_PAUSED', creative: { id: '9' } },
					],
				},
			],
			insights: [
				{
					data: [
						{
							campaign_id: '1',
							campaign_name: '[IA] Porto Resort',
							spend: '19.99',
							date_start: '2026-12-26',
						},
						{ campaign_id: '1', campaign_name: '[IA] Porto Resort', spend: '1.1', date_start: '2026-12-27' },
						{ campaign_id: '3', campaign_name: 'Antiga', spend: '4', date_start: '2026-12-02' },
					],
				},
			],
		}
		fetchFalso = spyOn(globalThis, 'fetch').mockImplementation((async (entrada: string | URL | Request) => {
			const url = new URL(String(entrada))
			const paginas = conta[url.pathname.split('/').at(-1) as keyof typeof conta]
			return Response.json(paginas[Number(url.searchParams.get('after') ?? 0)])
		}) as typeof fetch)
	})
	afterEach(() => {
		fetchFalso.mockRestore()
		log.mockRestore()
		delete process.env.META_ADS_TOKEN
	})

	it('traz campanhas, anúncios e gasto em centavos por dia', async () => {
		expect(await ler()).toEqual({
			campanhas: [
				// a miniatura é a do anúncio no ar
				{ id: '1', nome: '[IA] Porto Resort', noAr: true, imagem: 'https://m/12' },
				{ id: '2', nome: 'FGTS', noAr: false, imagem: null },
				{ id: '3', nome: 'Antiga', noAr: false, imagem: null },
			],
			anuncios: [
				{ id: '11', campanhaId: '1' },
				{ id: '12', campanhaId: '1' },
				{ id: '21', campanhaId: '2' },
			],
			gastos: [
				{ campanhaId: '1', dia: '2026-12-26', centavos: 1999 },
				{ campanhaId: '1', dia: '2026-12-27', centavos: 110 },
				{ campanhaId: '3', dia: '2026-12-02', centavos: 400 },
			],
		})
	})

	it('só lê, com o token no cabeçalho e nunca na URL, e pede o gasto por campanha e dia', async () => {
		await ler()
		for (const [url, pedido] of fetchFalso.mock.calls) {
			expect(pedido?.method ?? 'GET').toBe('GET')
			expect(new Headers(pedido?.headers).get('authorization')).toBe(`Bearer ${TOKEN}`)
			expect(String(url)).not.toContain(TOKEN)
			expect(pedido?.signal).toBeInstanceOf(AbortSignal)
		}
		const q = pedidos('insights')[0]?.searchParams
		expect(q?.get('level')).toBe('campaign')
		expect(q?.get('time_increment')).toBe('1')
		expect(JSON.parse(q?.get('time_range') ?? '{}').since).toBe('2026-12-01')
	})

	it('segue todas as páginas, pelo cursor', async () => {
		const [unica] = conta.insights
		conta.insights = [
			{ data: unica?.data.slice(0, 1) ?? [], paging: { cursors: { after: '1' }, next: 'https://graph/x' } },
			{ data: unica?.data.slice(1) ?? [], paging: { cursors: { after: 'fim' } } },
		]
		expect((await ler()).gastos).toHaveLength(3)
		expect(pedidos('insights').map(u => u.searchParams.get('after'))).toEqual([null, '1'])
	})

	it('a campanha que só aparece no gasto entra fora do ar: sem ela, o gasto não teria onde ser guardado', async () => {
		conta.insights[0]?.data.push({
			campaign_id: '9',
			campaign_name: 'Apagada',
			spend: '2',
			date_start: '2026-12-03',
		})
		expect((await ler()).campanhas.at(-1)).toEqual({ id: '9', nome: 'Apagada', noAr: false, imagem: null })
	})

	it('sem o token, falha ao ler, e não ao subir, sem ir à rede', async () => {
		delete process.env.META_ADS_TOKEN
		const { erro, logado } = await falha()
		expect(erro.code).toBe('FALHA_NA_LEITURA_DA_META')
		expect(logado).toContain('META_ADS_TOKEN ausente')
		expect(fetchFalso).not.toHaveBeenCalled()
	})

	it('a recusa da Meta falha com o status e o código dela no log, sem o token nem a mensagem', async () => {
		fetchFalso.mockResolvedValue(
			Response.json({ error: { code: 190, message: `token ${TOKEN} vencido` } }, { status: 401 }),
		)
		const { erro, logado } = await falha()
		expect(erro.code).toBe('FALHA_NA_LEITURA_DA_META')
		expect(logado).toContain('401')
		expect(logado).toContain('190')
		expect(logado).not.toContain(TOKEN)
	})

	it('rede fora, página quebrada e resposta estranha falham inteiras: nada vira gasto zero', async () => {
		fetchFalso.mockRejectedValueOnce(new TypeError('rede'))
		expect((await falha()).erro.code).toBe('FALHA_NA_LEITURA_DA_META')
		for (const linha of [
			{ campaign_id: '1', campaign_name: 'x', date_start: '2026-12-02' },
			{ campaign_id: '1', campaign_name: 'x', date_start: '2026-12-02', spend: 'abc' },
		]) {
			conta.insights = [{ data: [linha] }]
			expect((await falha()).erro.code).toBe('FALHA_NA_LEITURA_DA_META')
		}
		conta.insights = [{} as Pagina]
		expect((await falha()).erro.code).toBe('FALHA_NA_LEITURA_DA_META')
	})
})

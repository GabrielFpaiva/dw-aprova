import { describe, expect, it } from 'bun:test'
import { linksDoAcesso } from '@/lib/acessoAoApp'
import { GET } from './route'

const { android, ios, web } = linksDoAcesso()
const abrir = (userAgent?: string) =>
	GET(
		new Request('https://dwimoveisjp.com.br/app?fbclid=abc', {
			headers: userAgent ? { 'user-agent': userAgent } : {},
		}),
	)

const MAC =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'

/** O link da bio do Instagram: um endereço só, cada aparelho na sua loja. */
describe('/app', () => {
	for (const [aparelho, userAgent, destino] of [
		[
			'Instagram no Android',
			'Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Instagram 355.0.0.39.109 Android (34/14; 480dpi; 1080x2115; samsung; SM-S911B; dm1q; qcom; pt_BR; 654321000)',
			android,
		],
		[
			'Instagram no iPhone',
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Instagram 355.0.0.33.93 (iPhone15,2; iOS 18_0; pt_BR; pt; scale=3.00; 1179x2556; 654321000)',
			ios,
		],
		[
			'Chrome no Android',
			'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
			android,
		],
		[
			'Safari no iPhone',
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
			ios,
		],
		[
			'iPad que se apresenta como iPad',
			'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
			ios,
		],
		[
			'computador com Windows',
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
			web,
		],
		['sem User-Agent', undefined, web],
	] as const) {
		it(`${aparelho}: redireciona direto, temporário e sem cache compartilhado`, () => {
			const resposta = abrir(userAgent)
			expect(resposta.status).toBe(307)
			expect(resposta.headers.get('location')).toBe(destino)
			expect(resposta.headers.get('cache-control')).toBe('private, no-store')
			expect(resposta.headers.get('vary')).toBe('User-Agent')
		})
	}

	it('Macintosh pode ser Mac ou iPad: quem decide é o navegador, também sem cache', async () => {
		const resposta = abrir(MAC)
		expect(resposta.status).toBe(200)
		expect(resposta.headers.get('location')).toBeNull()
		expect(resposta.headers.get('content-type')).toBe('text/html; charset=utf-8')
		expect(resposta.headers.get('cache-control')).toBe('private, no-store')
		expect(resposta.headers.get('vary')).toBe('User-Agent')
		// sem JavaScript não há como saber: vai para a versão web, que abre nos dois
		expect(await resposta.text()).toContain(
			`<noscript><meta http-equiv="refresh" content="0;url=${web}"></noscript>`,
		)
	})
})

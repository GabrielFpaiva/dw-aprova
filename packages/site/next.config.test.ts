import { describe, expect, it } from 'bun:test'
import { imagensLiberadas } from './lib/imagensLiberadas'
import { configDoSite } from './next.config'

/**
 * Task 106, F-3/F-4: o cache das fotos cruas e o que o otimizador de imagens aceita. O host vem como
 * argumento, para o teste não depender da `NEXT_PUBLIC_SUPABASE_URL` do ambiente (o CI não a define).
 */
describe('next.config', () => {
	const config = configDoSite('https://abc.supabase.co')

	it('as fotos cruas de /empreendimentos/* ficam um dia no cache, com revalidação em segundo plano por uma semana', async () => {
		expect(await config.headers?.()).toEqual([
			{
				source: '/empreendimentos/:path*',
				headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
			},
		])
	})

	it('remotePatterns vem da constante de hosts liberados: não vazio, com o host e o bucket', () => {
		const liberadas = imagensLiberadas('https://abc.supabase.co')
		expect(liberadas).not.toHaveLength(0)
		expect(config.images?.remotePatterns).toEqual(liberadas)
		expect(config.images?.remotePatterns).toEqual([
			{
				protocol: 'https',
				hostname: 'abc.supabase.co',
				port: '',
				pathname: '/storage/v1/object/public/empreendimentos/**',
			},
		])
	})

	it('sem a variável, remotePatterns fica vazio, sem erro', () => {
		expect(configDoSite(undefined).images?.remotePatterns).toEqual([])
	})

	it('o maior candidato é 1920 w: nenhuma foto da landing passa de 1440 px, e 2048 w e 3840 w só repetiriam o arquivo na cota', () => {
		expect(config.images?.deviceSizes).toEqual([640, 750, 828, 1080, 1200, 1920])
		expect(config.images?.imageSizes).toBeUndefined()
	})

	it('o otimizador guarda cada variante por um dia', () => {
		expect(config.images?.minimumCacheTTL).toBe(86400)
	})
})

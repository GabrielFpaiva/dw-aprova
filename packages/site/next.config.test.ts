import { describe, expect, it } from 'bun:test'
import { IMAGENS_LIBERADAS } from './lib/imagensLiberadas'
import nextConfig from './next.config'

/** Task 106, F-3/F-4: o cache das fotos cruas e o que o otimizador de imagens aceita. */
describe('next.config', () => {
	it('as fotos cruas de /empreendimentos/* ficam um dia no cache, com revalidação em segundo plano por uma semana', async () => {
		const headers = await nextConfig.headers?.()
		expect(headers).toEqual([
			{
				source: '/empreendimentos/:path*',
				headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
			},
		])
	})

	it('remotePatterns vem da constante de hosts liberados, a mesma de fotoOtimizavel', () => {
		expect(nextConfig.images?.remotePatterns).toEqual(IMAGENS_LIBERADAS)
	})

	it('o otimizador guarda cada variante por um dia', () => {
		expect(nextConfig.images?.minimumCacheTTL).toBe(86400)
	})
})

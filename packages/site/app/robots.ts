import type { MetadataRoute } from 'next'
import { PODE_INDEXAR, URL_SITE } from '@/lib/site'

/**
 * robots.txt gerado.
 *
 * Cuidado que costuma passar batido: `Disallow` impede RASTREIO, não indexação. Uma URL
 * bloqueada ainda pode aparecer na busca se alguém apontar um link para ela — só que sem
 * descrição, porque o buscador não pôde ler a página. Para manter algo fora do índice de
 * verdade é preciso a meta `noindex`, e para o buscador ler essa meta ele precisa poder
 * entrar. Por isso o bloqueio geral aqui anda junto do `noindex` no layout.
 */
export default function robots(): MetadataRoute.Robots {
	if (!PODE_INDEXAR) {
		return { rules: { userAgent: '*', disallow: '/' } }
	}

	return {
		rules: {
			userAgent: '*',
			allow: '/',
			// painel do corretor e admin: mesma aplicação Next, mas não é conteúdo público
			disallow: ['/dwhub', '/api'],
		},
		sitemap: `${URL_SITE}/sitemap.xml`,
		host: URL_SITE,
	}
}

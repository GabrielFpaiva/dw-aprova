import type { MetadataRoute } from 'next'
import { ROTAS_PUBLICAS, URL_SITE } from '@/lib/site'

/** A home é o destino da campanha; as outras rotas apoiam. */
const PRIORIDADE: Record<string, number> = {
	'/': 1,
	'/como-funciona': 0.8,
	'/duvidas': 0.7,
	'/colaboradores': 0.6,
	// o texto que a 03 · Consentimento do app linka (task 29, frente 3)
	'/termos': 0.3,
	// o atendimento pelo Instagram: a Duda manda o link, e o cadastro do app na Meta pede a URL
	'/privacidade': 0.3,
}

export default function sitemap(): MetadataRoute.Sitemap {
	const agora = new Date()
	return ROTAS_PUBLICAS.map(rota => ({
		url: rota === '/' ? URL_SITE : `${URL_SITE}${rota}`,
		lastModified: agora,
		changeFrequency: 'monthly' as const,
		priority: PRIORIDADE[rota] ?? 0.5,
	}))
}

import type { NextConfig } from 'next'
import { imagensLiberadas } from './lib/imagensLiberadas'

/** O host vem por argumento para o teste afirmar o `remotePatterns` sem depender do ambiente. */
export const configDoSite = (supabaseUrl: string | undefined): NextConfig => ({
	images: {
		// o bucket público dos empreendimentos do projeto Supabase do build; vazio sem a variável
		// (as fotos da vitrine saem cruas, ver `fotoOtimizavel`). A mesma função gera `IMAGENS_LIBERADAS`.
		remotePatterns: imagensLiberadas(supabaseUrl),
		// cada variante fica um dia no cache do otimizador, e não os 60 s do padrão
		minimumCacheTTL: 86400,
	},
	// as fotos cruas de /empreendimentos/* servem o otimizador, o OG da campanha e o fallback do `onError`
	async headers() {
		return [
			{
				source: '/empreendimentos/:path*',
				headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
			},
		]
	},
	env: {
		// A Vercel só expõe `NEXT_PUBLIC_VERCEL_ENV` se a opção "Automatically expose System
		// Environment Variables" estiver ligada no projeto; `VERCEL_ENV` (só no servidor) sempre
		// existe lá. Sem este mapeamento, um projeto sem a opção liga a gate de produção em falso
		// aberto — a G06 vazaria link de task e "sem task" em produção.
		NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? '',
	},
})

export default configDoSite(process.env.NEXT_PUBLIC_SUPABASE_URL)

import type { NextConfig } from 'next'
import { imagensLiberadas } from './lib/imagensLiberadas'

/** O host vem por argumento para o teste afirmar o `remotePatterns` sem depender do ambiente. */
export const configDoSite = (supabaseUrl: string | undefined): NextConfig => ({
	images: {
		// o bucket público dos empreendimentos do projeto Supabase do build; vazio sem a variável
		// (as fotos da vitrine saem cruas, ver `fotoOtimizavel`). A mesma função gera `IMAGENS_LIBERADAS`.
		remotePatterns: imagensLiberadas(supabaseUrl),
		// cada variante fica um dia no cache do otimizador, e não as 4 h (14 400 s) do padrão do Next 16
		// (`minimumCacheTTL` em `next/dist/shared/lib/image-config.js`)
		minimumCacheTTL: 86400,
		// o 2560 w é das fotos da home ampliadas para 2880 px (hero e "Por que a DW"): nítidas em tela
		// retina de desktop. Sem os 2048 w e 3840 w do padrão: cada `w` conta como uma transformação a
		// mais na cota da Vercel (F-5). Nas fotos de 1440 px o otimizador não amplia: o 2560 w entrega a
		// mesma foto do 1920 w, mas conta como outra transformação (as capas internas aquecidas num
		// desktop retina pedem o 2560 w). Os `imageSizes` ficam no padrão.
		deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2560],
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
	// os e-mails enviados antes da troca de logo apontam para o logo-aprova.png, desenhado a 48x48 no cabeçalho
	// navy: reescrita, não redirecionamento (leitor de e-mail que não segue o 308 mostraria só o alt)
	async rewrites() {
		return [{ source: '/brand/logo-aprova.png', destination: '/brand/selo.png' }]
	},
	env: {
		// A Vercel só expõe `NEXT_PUBLIC_VERCEL_ENV` se a opção "Automatically expose System
		// Environment Variables" estiver ligada no projeto; `VERCEL_ENV` (só no servidor) sempre
		// existe lá. Sem este mapeamento, um projeto sem a opção liga a gate de produção em falso
		// aberto — a G06 vazaria link de task e "sem task" em produção.
		// Padrões para o site funcionar sem configurar nada na Vercel; a variável de verdade vence.
		NEXT_PUBLIC_VIDEO_URL:
			process.env.NEXT_PUBLIC_VIDEO_URL ||
			'https://bdvpuehruuycahqejnps.supabase.co/storage/v1/object/public/videos/lancamento-16x9.mp4',
		NEXT_PUBLIC_VIDEO_VERTICAL_URL:
			process.env.NEXT_PUBLIC_VIDEO_VERTICAL_URL ||
			'https://bdvpuehruuycahqejnps.supabase.co/storage/v1/object/public/videos/lancamento-9x16.mp4',
		NEXT_PUBLIC_VIDEO_LEGENDA_URL:
			process.env.NEXT_PUBLIC_VIDEO_LEGENDA_URL ||
			'https://bdvpuehruuycahqejnps.supabase.co/storage/v1/object/public/videos/lancamento.vtt',
		// sem APK padrão: o arquivo saiu do Supabase e o botão do Android volta com o link da Play
		NEXT_PUBLIC_APK_URL: process.env.NEXT_PUBLIC_APK_URL ?? '',
		NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? '',
	},
})

export default configDoSite(process.env.NEXT_PUBLIC_SUPABASE_URL)

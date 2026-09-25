import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
	env: {
		// A Vercel só expõe `NEXT_PUBLIC_VERCEL_ENV` se a opção "Automatically expose System
		// Environment Variables" estiver ligada no projeto; `VERCEL_ENV` (só no servidor) sempre
		// existe lá. Sem este mapeamento, um projeto sem a opção liga a gate de produção em falso
		// aberto — a G06 vazaria link de task e "sem task" em produção.
		NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? '',
	},
}

export default nextConfig

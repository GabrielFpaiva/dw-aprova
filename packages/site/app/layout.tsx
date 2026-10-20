import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Nunito_Sans } from 'next/font/google'
import { TrocaDeRota } from '@/components/TrocaDeRota'
import { PODE_INDEXAR, URL_SITE } from '@/lib/site'
import './globals.css'

/**
 * Nunito Sans conforme docs/handoff-landing-pablo.md, linha 129.
 * Pendente de decisão do Gabriel: o untitled.pen define `font: Inter` e 270 nós de texto
 * usam essa variável. Ver a spec da landing, divergência 1.
 */
const nunito = Nunito_Sans({
	subsets: ['latin'],
	weight: ['400', '600', '700', '800'],
	display: 'swap',
	variable: '--fonte',
})

const DESCRICAO = 'Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo.'

export const metadata: Metadata = {
	// sem isto as URLs de Open Graph ficam relativas e nao resolvem quando alguem compartilha
	metadataBase: new URL(URL_SITE),
	title: 'dwimoveisjp — Pensamos em sua casa, sua vida',
	description: DESCRICAO,
	alternates: { canonical: '/' },
	openGraph: {
		title: 'dwimoveisjp — Pensamos em sua casa, sua vida',
		description: DESCRICAO,
		url: '/',
		siteName: 'dwimoveisjp',
		locale: 'pt_BR',
		type: 'website',
		images: [{ url: '/brand/og.png', width: 1200, height: 630, alt: 'DW Imóveis JP' }],
	},
	twitter: {
		card: 'summary_large_image',
		title: 'dwimoveisjp — Pensamos em sua casa, sua vida',
		description: DESCRICAO,
		images: ['/brand/og.png'],
	},
	// o robots.txt bloqueia o rastreio; esta meta e o que de fato mantem fora do indice
	robots: PODE_INDEXAR ? { index: true, follow: true } : { index: false, follow: false, nocache: true },
}

export const viewport: Viewport = {
	themeColor: '#0b1b33',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		// a landing põe `js-motion` (e às vezes `forca-motion`) no <html> antes de hidratar
		// (`lib/movimento.ts`): sem isto a classe a mais acusa diferença de hidratação
		<html lang="pt-BR" className={nunito.variable} data-scroll-behavior="smooth" suppressHydrationWarning>
			<body style={{ fontFamily: 'var(--fonte), system-ui, sans-serif' }}>
				<TrocaDeRota>{children}</TrocaDeRota>
				{process.env.VERCEL_ENV === 'production' && process.env.ANALYTICS_APROVADO === 'true' && (
					<Analytics />
				)}
			</body>
		</html>
	)
}

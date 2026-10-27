import type { Metadata } from 'next'
import './heroui.css'
import './tokens.css'

const DESCRICAO = 'O painel da equipe DW Imóveis: leads, clientes, negociações, financiamento e estoque.'

/**
 * O link do Hub vai pelo WhatsApp (o convite, o link de uma tela): a prévia mostra o selo e o nome do Hub, e não a
 * capa do site. O `openGraph` daqui substitui o do layout raiz inteiro, por isso repete `siteName` e `locale`.
 */
export const metadata: Metadata = {
	title: 'DW Hub',
	description: DESCRICAO,
	// só o Hub instala: com o manifest na raiz (escopo `/`), o site instalado tomava os links do `/dwhub` no Android
	manifest: '/dwhub/manifest.webmanifest',
	openGraph: {
		title: 'DW Hub',
		description: DESCRICAO,
		siteName: 'dwimoveisjp',
		locale: 'pt_BR',
		type: 'website',
		images: [{ url: '/brand/og-hub.png', width: 1200, height: 630, alt: 'DW Hub' }],
	},
	twitter: {
		card: 'summary_large_image',
		title: 'DW Hub',
		description: DESCRICAO,
		images: ['/brand/og-hub.png'],
	},
}

/**
 * Hub (telas de autenticacao — docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md).
 *
 * O HeroUI v3 nao usa Provider (ver README de @heroui/react: "requires no <Provider>
 * wrapper"), entao este layout so existe para carregar o CSS do HeroUI escopado a
 * /dwhub sem tocar em app/layout.tsx nem em app/(marketing)/.
 */
export default function DwHubLayout({ children }: { children: React.ReactNode }) {
	return children
}

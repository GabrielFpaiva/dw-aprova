import type { MetadataRoute } from 'next'

/**
 * O manifest do site: quem "instala" a página no celular ganha o selo da DW na tela inicial, e não um
 * print da página. O maskable tem o selo com folga no fundo navy, para o recorte do Android não comer o anel.
 */
export default function manifest(): MetadataRoute.Manifest {
	return {
		name: 'DW Imóveis JP',
		short_name: 'DW Imóveis',
		description: 'Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo.',
		start_url: '/',
		display: 'standalone',
		background_color: '#031d3e',
		theme_color: '#0b1b33',
		icons: [
			{ src: '/brand/icone-192.png', sizes: '192x192', type: 'image/png' },
			{ src: '/brand/selo.png', sizes: '512x512', type: 'image/png' },
			{ src: '/brand/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
		],
	}
}

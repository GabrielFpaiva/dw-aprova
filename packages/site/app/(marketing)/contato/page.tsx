import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FormularioDeCaptura } from '@/components/captura/FormularioDeCaptura'
import { FotoDeCapa } from '@/components/landing/Capa'
import { tamanhosDaFoto } from '@/lib/capas'
import { capturaLigada, TEXTOS_DA_CAPTURA } from '@/lib/captura'
import { IMAGENS_CAPA } from '@/lib/conteudo'

export const metadata: Metadata = {
	title: 'Fale com a DW — DW Imóveis JP',
	description: 'Deixe seu nome e WhatsApp e converse com um corretor da DW Imóveis JP.',
	alternates: { canonical: '/contato' },
	// destino de anúncio, e não conteúdo: fora do índice mesmo com a indexação ligada
	robots: { index: false, follow: false },
}

/**
 * Página de captura (task 61, decisão 3 da supertask de 29/09): o destino de todo anúncio, bio e link
 * de corretor. Mesma capa sangrando das rotas da landing (`.story-hero`), com o formulário no lugar da
 * rolagem.
 *
 * Sem a `Barra`: o "Falar conosco" dela leva ao WhatsApp sem deixar o contato, e a página existe para
 * gravar o lead antes da conversa. O logo leva à home.
 *
 * **Desligada por padrão** (`CAPTURA_LIGADA`, ver `capturaLigada`): 404 até o lead da captura estar ao
 * alcance dos pedidos do titular (spec da task 61).
 */
export default function Contato() {
	if (!capturaLigada()) notFound()

	return (
		<main className="story-page captura-pagina">
			<section className="story-hero captura-hero" aria-labelledby="captura-titulo">
				{/* otimizada, sem aquecer (o /contato não está na barra); o filtro e o ken burns ficam no div */}
				<div className="story-hero-media">
					<FotoDeCapa src={IMAGENS_CAPA[1]} sizes={tamanhosDaFoto(IMAGENS_CAPA[1], 'contato')} />
				</div>
				<div className="story-hero-scrim" />
				<div className="shell captura-grade">
					<header className="captura-topo">
						<Link href="/" className="marca-dw">
							<Image src="/brand/selo.png" alt="DW Imóveis — Início" width={56} height={56} priority />
						</Link>
					</header>
					<div className="captura-copy">
						<p className="story-kicker">{TEXTOS_DA_CAPTURA.kicker}</p>
						<h1 id="captura-titulo">{TEXTOS_DA_CAPTURA.titulo}</h1>
						<p>{TEXTOS_DA_CAPTURA.apoio}</p>
					</div>
					<FormularioDeCaptura />
				</div>
			</section>
		</main>
	)
}

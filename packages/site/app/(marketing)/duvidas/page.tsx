import type { Metadata } from 'next'
import { Barra } from '@/components/hero/Barra'
import { IconeZap } from '@/components/hero/icones'
import { conversaNoWhatsapp, WHATSAPP } from '@/lib/conteudo'
import { CONVITE_DUVIDAS, DUVIDAS, MIDIA_DUVIDAS, TOPO_DUVIDAS } from '@/lib/duvidas'

export const metadata: Metadata = {
	title: 'Dúvidas frequentes sobre seu imóvel — DW Imóveis JP',
	description:
		'Tire dúvidas sobre entrada, FGTS, renda, documentos e análise para comprar seu imóvel em João Pessoa.',
	alternates: { canonical: '/duvidas' },
}

/**
 * Server Component puro: o FAQ não tem estado e o CTA é um link comum.
 *
 * Usa a gramática de cenas de /como-funciona — capa sangrando, kicker, faixa de fecho —
 * porque as quatro rotas precisam ler como o mesmo site. O que não muda é a regra do
 * conteúdo: as respostas ficam abertas, sem `<details>`, porque esconder resposta atrás de
 * clique cobra um gesto de quem só quer saber se precisa dar entrada.
 */
export default function Duvidas() {
	const conversa = conversaNoWhatsapp(WHATSAPP, CONVITE_DUVIDAS.mensagem)

	return (
		<main className="story-page">
			<div className="story-nav">
				<Barra />
			</div>

			<section className="story-hero faq-hero" aria-labelledby="duvidas-titulo">
				<div className="story-hero-media" style={{ backgroundImage: `url(${MIDIA_DUVIDAS})` }} />
				<div className="story-hero-scrim" />
				<div className="shell story-hero-copy">
					<p className="story-kicker">{TOPO_DUVIDAS.eyebrow}</p>
					<h1 id="duvidas-titulo">{TOPO_DUVIDAS.titulo}</h1>
					<p>{TOPO_DUVIDAS.apoio}</p>
				</div>
				<a className="story-scroll-hint" href="#perguntas">
					<span className="so-leitor">Role para as respostas</span>
					<span aria-hidden>↓</span>
				</a>
			</section>

			<section id="perguntas" className="story-section story-atendimento" aria-labelledby="perguntas-titulo">
				<div className="shell">
					<div className="story-revela">
						<p className="story-kicker">Sem jargão</p>
						<h2 id="perguntas-titulo">As dez que mais recebemos</h2>
					</div>

					<div className="story-atendimento-grid faq-grade">
						{DUVIDAS.map((duvida, i) => (
							<article className="story-atendimento-item story-revela faq-item" key={duvida.id}>
								<span className="story-item-number">{String(i + 1).padStart(2, '0')}</span>
								<h3>{duvida.pergunta}</h3>
								<p className="faq-resposta">{duvida.resposta}</p>
							</article>
						))}
					</div>
				</div>
			</section>

			<section className="story-final">
				<div className="shell story-final-inner">
					<div>
						<p className="story-kicker">{CONVITE_DUVIDAS.titulo}</p>
						<h2>{CONVITE_DUVIDAS.texto}</h2>
					</div>
					<a className="btn btn-cta" href={conversa}>
						<IconeZap tamanho={20} />
						{CONVITE_DUVIDAS.acao}
					</a>
				</div>
			</section>
		</main>
	)
}

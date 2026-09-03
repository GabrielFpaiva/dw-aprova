import type { Metadata } from 'next'
import Link from 'next/link'
import { Barra } from '@/components/hero/Barra'
import { IconeSeta, IconeZap } from '@/components/hero/icones'
import { WHATSAPP } from '@/lib/conteudo'
import { CONVITE_DUVIDAS, DUVIDAS, TOPO_DUVIDAS } from '@/lib/duvidas'

export const metadata: Metadata = {
	title: 'Dúvidas frequentes sobre seu imóvel — DW Imóveis JP',
	description:
		'Tire dúvidas sobre entrada, FGTS, renda, documentos e análise para comprar seu imóvel em João Pessoa.',
	alternates: { canonical: '/duvidas' },
}

/**
 * Server Component puro: o FAQ não tem estado e o CTA é um link comum.
 *
 * As respostas ficam abertas, sem `<details>`. A §5.1 da spec proíbe a sanfona, e o motivo
 * é o público: esconder resposta atrás de clique cobra um gesto de quem só quer saber se
 * precisa dar entrada.
 */
export default function Duvidas() {
	const conversa = `${WHATSAPP}?text=${encodeURIComponent(CONVITE_DUVIDAS.mensagem)}`

	return (
		<>
			<Barra tema="claro" />
			<main className="shell faq">
				<Link href="/" className="voltar">
					<IconeSeta tamanho={18} lado="esquerda" />
					Voltar
				</Link>

				<header className="faq-topo">
					<p className="eyebrow">{TOPO_DUVIDAS.eyebrow}</p>
					<h1>{TOPO_DUVIDAS.titulo}</h1>
					<p className="faq-apoio">{TOPO_DUVIDAS.apoio}</p>
				</header>

				<div className="faq-lista">
					{DUVIDAS.map((duvida, i) => (
						<section className="faq-item" key={duvida.id}>
							{/* o numero orienta a leitura, mas ler "zero um" antes de cada pergunta atrapalha */}
							<p className="faq-numero" aria-hidden="true">
								{String(i + 1).padStart(2, '0')}
							</p>
							<h2>{duvida.pergunta}</h2>
							<p className="faq-resposta">{duvida.resposta}</p>
						</section>
					))}
				</div>

				<aside className="faq-convite">
					<h2>{CONVITE_DUVIDAS.titulo}</h2>
					<p>{CONVITE_DUVIDAS.texto}</p>
					<a className="btn btn-cta" href={conversa}>
						<IconeZap tamanho={20} />
						{CONVITE_DUVIDAS.acao}
					</a>
				</aside>
			</main>
		</>
	)
}

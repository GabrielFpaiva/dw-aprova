import Link from 'next/link'
import { WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/** "Do CPF à chave": o título e o convite à esquerda, os três passos e o link para /como-funciona à direita. */
export function Passos() {
	const { titulo, acao, mais, itens } = HOME.passos
	return (
		<section className="lp-secao lp-passos lp-revela" aria-labelledby="passos-titulo">
			<div className="lp-passos-cabeca">
				<DoisTons texto={titulo} id="passos-titulo" />
				<a className="btn btn-cta btn-pill" href={WHATSAPP}>
					{acao} <span aria-hidden="true">→</span>
				</a>
			</div>
			<div className="lp-passos-direita">
				<ol className="lp-passos-lista">
					{itens.map((passo, i) => (
						<li key={passo.forte}>
							<span className="lp-passo-numero">{String(i + 1).padStart(2, '0')}</span>
							<DoisTons texto={passo} como="p" className="lp-passo-frase" />
						</li>
					))}
				</ol>
				<div className="lp-passos-fim">
					<Link className="lp-mais" href="/como-funciona">
						{mais} <span aria-hidden="true">→</span>
					</Link>
				</div>
			</div>
		</section>
	)
}

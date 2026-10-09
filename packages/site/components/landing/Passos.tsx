import Link from 'next/link'
import { Escalona } from '@/components/motion/Escalona'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/**
 * "Do CPF à chave": o título e o convite à esquerda, os três passos e o link para /como-funciona à
 * direita. O título entra linha a linha e os passos em cascata.
 */
export function Passos() {
	const { titulo, acao, mais, itens } = HOME.passos
	return (
		<section className="lp-secao lp-passos" aria-labelledby="passos-titulo">
			<div className="lp-passos-cabeca">
				<RevelaLinhas texto={titulo} className="lp-titulo" id="passos-titulo" />
				<a className="btn btn-cta btn-pill" href={WHATSAPP}>
					{acao} <span aria-hidden="true">→</span>
				</a>
			</div>
			<div className="lp-passos-direita">
				<Escalona como="ol" className="lp-passos-lista">
					{itens.map((passo, i) => (
						<li key={passo.forte}>
							<span className="lp-passo-numero">{String(i + 1).padStart(2, '0')}</span>
							<DoisTons texto={passo} como="p" className="lp-passo-frase" />
						</li>
					))}
				</Escalona>
				<div className="lp-passos-fim">
					<Link className="lp-mais" href="/como-funciona">
						{mais} <span aria-hidden="true">→</span>
					</Link>
				</div>
			</div>
		</section>
	)
}

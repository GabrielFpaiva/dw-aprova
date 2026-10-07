import Link from 'next/link'
import { Escalona } from '@/components/motion/Escalona'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { HOME } from '@/lib/home'

/** Respostas abertas, sem `<details>`: mesma regra de /duvidas. */
export function DuvidasDaHome() {
	const { titulo, mais, itens } = HOME.duvidas
	return (
		<section className="lp-faixa-bege" aria-labelledby="duvidas-home-titulo">
			<div className="lp-secao lp-duvidas-secao">
				<RevelaLinhas texto={titulo} className="lp-titulo" id="duvidas-home-titulo" />
				<Escalona className="lp-duvidas">
					{itens.map(d => (
						<article key={d.id}>
							<h3>{d.pergunta}</h3>
							<p>{d.resposta}</p>
						</article>
					))}
				</Escalona>
				<Link className="lp-mais" href="/duvidas">
					{mais} <span aria-hidden="true">→</span>
				</Link>
			</div>
		</section>
	)
}

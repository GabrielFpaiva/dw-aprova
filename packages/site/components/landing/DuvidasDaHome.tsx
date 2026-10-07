import Link from 'next/link'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/** Respostas abertas, sem `<details>`: mesma regra de /duvidas. */
export function DuvidasDaHome() {
	const { titulo, mais, itens } = HOME.duvidas
	return (
		<section className="lp-faixa-bege" aria-labelledby="duvidas-home-titulo">
			<div className="lp-secao lp-duvidas-secao lp-revela">
				<DoisTons texto={titulo} id="duvidas-home-titulo" />
				<div className="lp-duvidas">
					{itens.map(d => (
						<article key={d.id}>
							<h3>{d.pergunta}</h3>
							<p>{d.resposta}</p>
						</article>
					))}
				</div>
				<Link className="lp-mais" href="/duvidas">
					{mais} <span aria-hidden="true">→</span>
				</Link>
			</div>
		</section>
	)
}

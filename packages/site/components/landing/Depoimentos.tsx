import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/** Faixa de depoimentos com rolagem nativa e `scroll-snap`, sem autoplay. */
export function Depoimentos() {
	const { titulo, itens } = HOME.depoimentos
	return (
		<section className="lp-depoimentos-secao lp-revela" aria-labelledby="depoimentos-titulo">
			<DoisTons texto={titulo} id="depoimentos-titulo" />
			{/* região rolável precisa de foco para quem usa teclado conseguir rolar */}
			<ul
				className="lp-depoimentos"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável tem de receber foco
				tabIndex={0}
				aria-label="Depoimentos. Role para os lados para ver todos."
			>
				{itens.map(d => (
					<li key={d.id}>
						<blockquote>
							<p>“{d.texto}”</p>
							<footer>
								<strong>{d.nome}</strong>
								<span>{d.bairro}</span>
							</footer>
						</blockquote>
					</li>
				))}
			</ul>
		</section>
	)
}

import { Escalona } from '@/components/motion/Escalona'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { HOME } from '@/lib/home'

/** Faixa de depoimentos com rolagem nativa e `scroll-snap`, sem autoplay. Os cartões entram em cascata. */
export function Depoimentos() {
	const { titulo, itens } = HOME.depoimentos
	return (
		<section className="lp-depoimentos-secao" aria-labelledby="depoimentos-titulo">
			<RevelaLinhas texto={titulo} className="lp-titulo" id="depoimentos-titulo" />
			{/* região rolável precisa de foco para quem usa teclado conseguir rolar */}
			<Escalona
				como="ul"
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
			</Escalona>
		</section>
	)
}

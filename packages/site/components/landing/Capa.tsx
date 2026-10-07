import type { DoisTons as Texto } from '@/lib/home'
import { DoisTons } from './DoisTons'

/**
 * A abertura das rotas internas (pen L03.2/L04.2/L05.2): a foto de capa em tela cheia atrás do
 * título, com o véu navy, e a barra branca por cima.
 *
 * A foto continua `background-image` de `.story-hero-media`: é a mesma URL que a barra baixa
 * adiantado (`lib/capas.ts`), e a troca de rota anima o `.story-hero-copy` em cascata.
 */
export function Capa({
	id,
	rotulo,
	titulo,
	frase,
	foto,
}: {
	id: string
	rotulo: string
	titulo: Texto
	frase: string
	foto: string
}) {
	return (
		<section className="lp-capa" aria-labelledby={id}>
			<div className="story-hero-media" style={{ backgroundImage: `url(${foto})` }} />
			<div className="story-hero-copy lp-capa-texto">
				<p className="lp-rotulo">{rotulo}</p>
				<DoisTons texto={titulo} como="h1" className="lp-display-interna" id={id} />
				<p className="lp-capa-frase">{frase}</p>
			</div>
			<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
		</section>
	)
}

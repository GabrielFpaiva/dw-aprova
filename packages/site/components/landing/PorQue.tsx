import Image from 'next/image'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/** "Por que a DW": a frase em dois tons ao lado do rótulo e uma foto larga de empreendimento embaixo. */
export function PorQue() {
	const { rotulo, texto, foto } = HOME.porQue
	return (
		<section className="lp-secao lp-porque lp-revela" aria-label={rotulo}>
			<p className="lp-rotulo">{rotulo}</p>
			<DoisTons texto={texto} como="p" className="lp-dois-tons" />
			<div className="lp-midia">
				<Image src={foto} alt="" fill sizes="(min-width: 820px) 1120px, 100vw" />
			</div>
		</section>
	)
}

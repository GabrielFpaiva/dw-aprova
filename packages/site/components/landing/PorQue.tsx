import Image from 'next/image'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/** "Por que a DW" (pen L01.3/L02.3): a frase em dois tons, branca, sobre a foto de ponta a ponta com véu. */
export function PorQue() {
	const { rotulo, texto, foto } = HOME.porQue
	return (
		<section className="lp-foto-secao lp-porque" aria-label={rotulo}>
			<Image className="lp-foto-fundo" src={foto} alt="" fill sizes="100vw" />
			<div className="lp-foto-conteudo lp-revela">
				<div className="lp-foto-linha">
					<p className="lp-rotulo">{rotulo}</p>
					<DoisTons texto={texto} como="p" className="lp-dois-tons" />
				</div>
			</div>
		</section>
	)
}

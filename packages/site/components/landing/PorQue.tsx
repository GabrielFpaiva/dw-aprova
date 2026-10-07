import { RevelaImagem } from '@/components/motion/RevelaImagem'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { HOME } from '@/lib/home'

/**
 * "Por que a DW" (pen L01.3/L02.3): a frase em dois tons, branca, sobre a foto de ponta a ponta
 * com véu. A foto entra subindo pelo recorte e anda mais devagar que a página; a frase entra
 * linha a linha. Fica por cima do hero, que encolhe por baixo dela ao rolar.
 */
export function PorQue() {
	const { rotulo, texto, foto } = HOME.porQue
	return (
		<section className="lp-foto-secao lp-porque" aria-label={rotulo}>
			<RevelaImagem className="lp-porque-foto" src={foto} alt="" sizes="100vw" />
			<div className="lp-foto-conteudo">
				<div className="lp-foto-linha">
					<RevelaLinhas texto={rotulo} como="p" className="lp-rotulo" />
					<RevelaLinhas texto={texto} como="p" className="lp-dois-tons" atraso={0.12} />
				</div>
			</div>
		</section>
	)
}

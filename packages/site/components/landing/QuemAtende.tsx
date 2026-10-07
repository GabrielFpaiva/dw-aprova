import Link from 'next/link'
import { Escalona } from '@/components/motion/Escalona'
import { RevelaImagem } from '@/components/motion/RevelaImagem'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { FOTO_CONJUNTA, MIDIA_COLABORADORES } from '@/lib/corretores'
import { HOME } from '@/lib/home'

/**
 * "Quem atende você" (pen L01.6/L02.6): título, frase e link brancos sobre a foto de ponta a ponta.
 *
 * A foto dos dois juntos ainda é `null` (falta autorização de imagem): até ela chegar, entra a
 * mesma foto de empreendimento que abre /colaboradores, sem texto alternativo de pessoa.
 *
 * A foto entra pelo recorte e anda devagar por dentro; título linha a linha; frase e link em cascata.
 */
export function QuemAtende() {
	const { rotulo, titulo, frase, mais } = HOME.quemAtende
	const foto = FOTO_CONJUNTA.foto ?? MIDIA_COLABORADORES
	const alt = FOTO_CONJUNTA.foto ? FOTO_CONJUNTA.alt : ''
	return (
		<section className="lp-foto-secao lp-quem" aria-labelledby="quem-titulo">
			<RevelaImagem
				className="lp-foto-mv"
				src={foto}
				alt={alt}
				sizes="100vw"
				posicao={FOTO_CONJUNTA.foto ? FOTO_CONJUNTA.foco : 'center'}
			/>
			<div className="lp-foto-conteudo">
				<div className="lp-foto-linha">
					<RevelaLinhas texto={rotulo} como="p" className="lp-rotulo" />
					<RevelaLinhas texto={titulo} className="lp-titulo" id="quem-titulo" atraso={0.1} />
				</div>
				<div className="lp-foto-linha">
					<Escalona className="lp-quem-texto">
						<p className="lp-quem-frase">{frase}</p>
						<Link className="lp-mais" href="/colaboradores">
							{mais} <span aria-hidden="true">→</span>
						</Link>
					</Escalona>
				</div>
			</div>
		</section>
	)
}

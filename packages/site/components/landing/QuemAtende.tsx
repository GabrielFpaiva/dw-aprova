import Image from 'next/image'
import Link from 'next/link'
import { FOTO_CONJUNTA, MIDIA_COLABORADORES } from '@/lib/corretores'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/**
 * "Quem atende você" (pen L01.6/L02.6): título, frase e link brancos sobre a foto de ponta a ponta.
 *
 * A foto dos dois juntos ainda é `null` (falta autorização de imagem): até ela chegar, entra a
 * mesma foto de empreendimento que abre /colaboradores, sem texto alternativo de pessoa.
 */
export function QuemAtende() {
	const { rotulo, titulo, frase, mais } = HOME.quemAtende
	const foto = FOTO_CONJUNTA.foto ?? MIDIA_COLABORADORES
	const alt = FOTO_CONJUNTA.foto ? FOTO_CONJUNTA.alt : ''
	return (
		<section className="lp-foto-secao lp-quem" aria-labelledby="quem-titulo">
			<Image
				className="lp-foto-fundo"
				src={foto}
				alt={alt}
				fill
				sizes="100vw"
				style={{ objectPosition: FOTO_CONJUNTA.foto ? FOTO_CONJUNTA.foco : 'center' }}
			/>
			<div className="lp-foto-conteudo lp-revela">
				<div className="lp-foto-linha">
					<p className="lp-rotulo">{rotulo}</p>
					<DoisTons texto={titulo} id="quem-titulo" />
				</div>
				<div className="lp-foto-linha">
					<div className="lp-quem-texto">
						<p className="lp-quem-frase">{frase}</p>
						<Link className="lp-mais" href="/colaboradores">
							{mais} <span aria-hidden="true">→</span>
						</Link>
					</div>
				</div>
			</div>
		</section>
	)
}

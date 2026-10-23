'use client'

import { motion } from 'motion/react'
import Image from 'next/image'
import { type CSSProperties, useRef, useState } from 'react'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { TexturaDeAbertura } from '@/components/motion/TexturaDeAbertura'
import { useCapaAoRolar } from '@/components/motion/useCapaAoRolar'
import { type FotoDaCapa, TAMANHOS_DA_CAPA, tamanhosDaFoto } from '@/lib/capas'
import type { DoisTons as Texto } from '@/lib/home'
import { useMovimento } from '@/lib/useMovimento'

/**
 * Uma foto de fundo pelo otimizador do Next: `next/image` `fill` dentro do `div` que já existia, que
 * continua guardando escala, recorte, filtro e ken burns; a `img` só preenche (`object-fit: cover`
 * no CSS de quem a usa). Acima da dobra (hero, capas, `/contato`) leva `preload` e
 * `fetchPriority="high"`.
 *
 * Se o otimizador falhar (fora do ar, ou a cota da Vercel estourada), o `onError` troca uma vez
 * para a foto crua. A troca vale para aquele `src`: um `src` novo (o passo seguinte do
 * /como-funciona) volta a tentar o otimizador.
 */
export function FotoDeCapa({
	src,
	className,
	sizes = TAMANHOS_DA_CAPA,
	acimaDaDobra = true,
}: {
	src: string
	className?: string
	sizes?: string
	acimaDaDobra?: boolean
}) {
	const [crua, setCrua] = useState<string | null>(null)
	const semOtimizar = crua === src
	return (
		<Image
			className={className}
			src={src}
			alt=""
			fill
			sizes={sizes}
			preload={acimaDaDobra}
			fetchPriority={acimaDaDobra ? 'high' : undefined}
			unoptimized={semOtimizar}
			onError={() => {
				if (!semOtimizar) setCrua(src)
			}}
		/>
	)
}

/**
 * A abertura das rotas internas (pen L03.2/L04.2/L05.2), com a abertura de cinema do hero da
 * home: sobre o navy com a textura (`TexturaDeAbertura`), a foto abre do meio da tela até a tela
 * inteira, o título sobe linha a linha de trás da máscara, e ao rolar a foto vira cartão por
 * baixo da seção seguinte (`useCapaAoRolar`). O véu navy vai dentro do recorte.
 *
 * A foto é a `FotoDeCapa` dentro de `.story-hero-media`, com o `sizes` da largura em que ela é
 * desenhada na caixa da capa (`tamanhosDaFoto`): o mesmo `srcSet` e o mesmo `sizes` que a barra
 * aquece nas outras rotas depois do `load`, fora de conexão lenta (`lib/capas.ts`). A troca de rota
 * anima o `.story-hero-copy` em cascata.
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
	foto: FotoDaCapa
}) {
	const movimento = useMovimento()
	const secao = useRef<HTMLElement>(null)
	const rolar = useCapaAoRolar(secao)
	return (
		<section ref={secao} className="lp-capa lp-capa-cinema" aria-labelledby={id}>
			<TexturaDeAbertura />
			<motion.div className="lp-capa-palco" style={{ y: movimento ? rolar.palcoY : 0 }}>
				<motion.div className="lp-capa-moldura" style={{ clipPath: movimento ? rolar.recorte : 'none' }}>
					<div className="lp-capa-abre mv-abre">
						<motion.div
							className="story-hero-media mv-abre-zoom"
							style={{ scale: movimento ? rolar.fotoEscala : 1 }}
						>
							<FotoDeCapa src={foto} sizes={tamanhosDaFoto(foto, 'capa')} />
						</motion.div>
						<div className="lp-capa-veu" />
					</div>
				</motion.div>
			</motion.div>
			<motion.div
				className="story-hero-copy lp-capa-texto"
				style={movimento ? { opacity: rolar.textoOpacidade, y: rolar.textoY } : { opacity: 1, y: 0 }}
			>
				<p className="lp-rotulo mv-sobe-carga" style={{ '--mv-atraso': '0.75s' } as CSSProperties}>
					{rotulo}
				</p>
				<RevelaLinhas texto={titulo} como="h1" className="lp-display-interna" id={id} carga atraso={0.85} />
				<p className="lp-capa-frase mv-sobe-carga" style={{ '--mv-atraso': '1.25s' } as CSSProperties}>
					{frase}
				</p>
			</motion.div>
			<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
		</section>
	)
}

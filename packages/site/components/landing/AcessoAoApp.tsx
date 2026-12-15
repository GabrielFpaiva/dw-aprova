import Image from 'next/image'
import { BotoesDasLojas } from '@/components/app/BotoesDasLojas'
import { VitrineDoApp } from '@/components/app/VitrineDoApp'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { APP } from '@/lib/app'

/**
 * O app da DW na home, logo depois do hero (task da LP, 14/12): as lojas grandes logo abaixo do título, e o que o app
 * faz pela pessoa, com uma tela do app para cada coisa. É a seção `#baixar`, para onde o "Baixar o app" leva no
 * computador: as lojas ficam no alto dela para estarem à vista quando a página chega.
 * Aberta a todos (decisão do Gabriel, 04/12). Passa por cima do hero ao rolar (`.lp-casa > .lp-app`).
 */
export function AcessoAoApp() {
	const { titulo, frase } = APP
	return (
		<section className="lp-app" id="baixar" aria-labelledby="acesso-titulo">
			<div className="lp-app-dentro">
				<div className="lp-app-cabeca">
					<Image
						className="lp-app-marca"
						src="/brand/dw-aprova-horizontal-cores.png"
						alt="DW Aprova"
						width={200}
						height={50}
					/>
					<RevelaLinhas texto={titulo} className="lp-titulo" id="acesso-titulo" />
					<p className="lp-app-frase">{frase}</p>
					<div className="lp-app-lojas">
						<BotoesDasLojas />
					</div>
				</div>
				<VitrineDoApp />
			</div>
		</section>
	)
}

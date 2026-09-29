import type { LucideIcon } from 'lucide-react'
import { useVezDaTroca } from './EntraAoTrocar'

export interface IndicadorProps {
	rotulo: string
	icone: LucideIcon
	valor: string
	detalhe: string
}

/**
 * C · Indicador (swirV). O valor que muda com a tela aberta (a releitura de 30 s trouxe um processo
 * novo, a ação tirou um da fila) entra de novo, subindo (`data-trocou`, bloco "Animações" do
 * `catalogo.css`); na montagem, nada anima.
 */
export function Indicador({ rotulo, icone: Icone, valor, detalhe }: IndicadorProps) {
	const vez = useVezDaTroca(valor)
	return (
		<section className="dwhub-indicador" aria-label={rotulo}>
			<div className="dwhub-indicador-topo">
				<span className="dwhub-indicador-rotulo">{rotulo}</span>
				<Icone size={18} />
			</div>
			<span key={vez} className="dwhub-indicador-valor" data-trocou={vez > 0 || undefined}>
				{valor}
			</span>
			<span className="dwhub-indicador-detalhe">{detalhe}</span>
		</section>
	)
}

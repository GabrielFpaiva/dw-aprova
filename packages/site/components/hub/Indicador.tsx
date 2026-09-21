import type { LucideIcon } from 'lucide-react'

export interface IndicadorProps {
	rotulo: string
	icone: LucideIcon
	valor: string
	detalhe: string
}

/** C · Indicador (swirV). */
export function Indicador({ rotulo, icone: Icone, valor, detalhe }: IndicadorProps) {
	return (
		<section className="dwhub-indicador" aria-label={rotulo}>
			<div className="dwhub-indicador-topo">
				<span className="dwhub-indicador-rotulo">{rotulo}</span>
				<Icone size={18} />
			</div>
			<span className="dwhub-indicador-valor">{valor}</span>
			<span className="dwhub-indicador-detalhe">{detalhe}</span>
		</section>
	)
}

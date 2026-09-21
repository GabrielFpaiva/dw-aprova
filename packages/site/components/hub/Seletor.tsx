import { ChevronDown, type LucideIcon } from 'lucide-react'

export interface SeletorProps {
	icone: LucideIcon
	rotulo: string
	aoClicar?: () => void
}

/** Gatilho de filtro com seta (A01 · Filtro, XfLGW). */
export function Seletor({ icone: Icone, rotulo, aoClicar }: SeletorProps) {
	return (
		<button type="button" className="dwhub-seletor" data-slot="seletor" onClick={aoClicar}>
			<Icone className="dwhub-seletor-icone" size={17} />
			{rotulo}
			<ChevronDown className="dwhub-seletor-seta" size={16} />
		</button>
	)
}

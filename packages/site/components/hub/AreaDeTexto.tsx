import type { LucideIcon } from 'lucide-react'
import { type TextareaHTMLAttributes, useId } from 'react'

export interface AreaDeTextoProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
	rotulo: string
	/** Altura da caixa como no nó: 92 (C03 · Motivo), 72 (C07 · Descrição), 110 (C05), 88 (B03). */
	altura: number
	/** O C · Campo esticado: ícone à esquerda e o texto ao lado dele (B03 · Motivo da liberação). */
	icone?: LucideIcon
	ajuda?: string
}

/** Rótulo e caixa de texto livre, padding 14 e texto com lineHeight 1.5 (C03 · Motivo, A56FF6). */
export function AreaDeTexto({ rotulo, altura, icone: Icone, ajuda, ...textarea }: AreaDeTextoProps) {
	const id = useId()
	const caixa = <textarea id={id} data-slot="area-de-texto" style={{ height: altura }} {...textarea} />
	return (
		<div className="dwhub-area-texto">
			<label htmlFor={id}>{rotulo}</label>
			{Icone ? (
				<div className="dwhub-area-texto-caixa" style={{ height: altura }}>
					<Icone size={18} />
					{caixa}
				</div>
			) : (
				caixa
			)}
			{ajuda ? <p className="dwhub-campo-ajuda">{ajuda}</p> : null}
		</div>
	)
}

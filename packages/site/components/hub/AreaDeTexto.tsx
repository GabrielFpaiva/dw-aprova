import { type TextareaHTMLAttributes, useId } from 'react'

export interface AreaDeTextoProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
	rotulo: string
	/** Altura da caixa como no nó: 92 (C03 · Motivo), 72 (C07 · Descrição), 110 (C05). */
	altura: number
}

/** Rótulo e caixa de texto livre, padding 14 e texto com lineHeight 1.5 (C03 · Motivo, A56FF6). */
export function AreaDeTexto({ rotulo, altura, ...textarea }: AreaDeTextoProps) {
	const id = useId()
	return (
		<div className="dwhub-area-texto">
			<label htmlFor={id}>{rotulo}</label>
			<textarea id={id} data-slot="area-de-texto" style={{ height: altura }} {...textarea} />
		</div>
	)
}

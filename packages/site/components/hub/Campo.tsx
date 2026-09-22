import type { LucideIcon } from 'lucide-react'
import { type InputHTMLAttributes, useId } from 'react'

export interface CampoProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
	rotulo: string
	icone: LucideIcon
	ajuda?: string
}

/** C · Campo (TVu4U): rótulo, caixa de 52 com ícone e valor, ajuda opcional. */
export function Campo({ rotulo, icone: Icone, ajuda, ...input }: CampoProps) {
	const id = useId()
	return (
		<div className="dwhub-campo">
			<label htmlFor={id}>{rotulo}</label>
			<div className="dwhub-campo-caixa" data-slot="campo">
				<Icone size={18} />
				<input id={id} {...input} />
			</div>
			{ajuda ? <p className="dwhub-campo-ajuda">{ajuda}</p> : null}
		</div>
	)
}

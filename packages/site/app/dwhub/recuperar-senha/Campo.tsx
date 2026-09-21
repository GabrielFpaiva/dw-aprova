import type { LucideIcon } from 'lucide-react'
import type { InputHTMLAttributes } from 'react'

/**
 * `C · Campo` do design (label + icone + input + ajuda opcional), reconstruido localmente
 * porque a tela 03 e a unica agente mexendo nesta pasta — ver
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md secao 3 para as medidas
 * (altura 52px, radius 14px) e secao 5 para os icones.
 */
interface CampoProps extends InputHTMLAttributes<HTMLInputElement> {
	label: string
	icone: LucideIcon
	ajuda?: string
}

export function Campo({ label, icone: Icone, ajuda, id, ...inputProps }: CampoProps) {
	return (
		<div className="rs-campo">
			<label htmlFor={id}>{label}</label>
			<div className="rs-campo-caixa">
				<Icone size={18} />
				<input id={id} {...inputProps} />
			</div>
			{ajuda ? <p className="rs-campo-ajuda">{ajuda}</p> : null}
		</div>
	)
}

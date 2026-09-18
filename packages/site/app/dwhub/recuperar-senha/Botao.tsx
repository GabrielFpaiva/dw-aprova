import type { LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'

/**
 * `C · Botão` (CTA gradiente) e sua variante secundaria (contorno), reconstruidos
 * localmente pelo mesmo motivo do Campo.tsx — ver secao 1 do doc visual para as cores
 * exatas do gradiente (240deg, #97D700 -> #2E9D45, texto escuro).
 */
interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	icone: LucideIcon
	secundario?: boolean
}

export function Botao({ icone: Icone, secundario, children, className, ...buttonProps }: BotaoProps) {
	const classe = secundario ? 'rs-botao-secundario' : 'rs-botao'
	return (
		<button type="button" className={className ? `${classe} ${className}` : classe} {...buttonProps}>
			<Icone size={18} />
			{children}
		</button>
	)
}
